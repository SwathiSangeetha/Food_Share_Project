const express = require("express");
const Donation = require("../models/Donation");
const DonationRequest = require("../models/DonationRequest");
const Receiver = require("../models/Receiver");
const Donor = require("../models/Donor");
const NGO = require("../models/NGO");
const Notification = require("../models/Notification");
const { attachUserIfPresent } = require("../middleware/authMiddleware");
const { validateServiceArea, haversineKm, buildCityRegex } = require("../utils/locationGuard");
const {
  normalizeQuantityUnit,
  meetsNgoQuantityThreshold,
  QUANTITY_UNITS,
} = require("../utils/foodRules");
const { evaluateNgos, findSuitableNgos, findNgoByIdentifier } = require("../utils/ngoMatcher");
const roleDb = require("../utils/roleDatabases");

const router = express.Router();
router.use(attachUserIfPresent);

function validDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function ngoSnapshot(ngo, donorLat, donorLng) {
  const lat = Number(ngo.lat);
  const lng = Number(ngo.lng);
  return {
    source: "ngo",
    ngoId: ngo._id,
    name: ngo.orgName,
    type: "ngo",
    address: ngo.pickupAddress || `${ngo.city}, Tamil Nadu`,
    city: ngo.city,
    phone: ngo.phone || "",
    contact: ngo.name || ngo.orgName,
    orgEmail: ngo.email,
    lat,
    lng,
    distanceKm: Number.isFinite(lat) && Number.isFinite(lng)
      ? haversineKm(donorLat, donorLng, lat, lng)
      : 0,
    verified: true,
  };
}

async function upsertDonorRecord(donation) {
  if (!donation?.donorEmail) return;
  try {
    const existing = await Donor.findOne({ email: donation.donorEmail });
    if (existing) {
      existing.donationsCount = (existing.donationsCount || 0) + 1;
      if (!existing.address && donation.pickupAddress) existing.address = donation.pickupAddress;
      if (!existing.city && donation.city) existing.city = donation.city;
      await existing.save();
    } else {
      await Donor.create({
        name: donation.donorName || "Food Donor",
        email: donation.donorEmail,
        password: `Donor@${Date.now()}!Aa1`,
        phone: donation.donorPhone || "9876543210",
        city: donation.city,
        address: donation.pickupAddress || "",
        role: "donor",
      });
    }

    const donor = await Donor.findOne({ email: donation.donorEmail }).select("_id").lean();
    roleDb.upsertDonorProfile({
      donorId: donor?._id || donation.donorUserId,
      name: donation.donorName,
      email: donation.donorEmail,
      phone: donation.donorPhone,
      address: donation.pickupAddress,
      city: donation.city,
    }).catch(() => {});
  } catch (err) {
    console.warn("Could not upsert donor record:", err.message);
  }
}

async function createDonationRequest({ donation, ngo, requestType, message, status = "Pending" }) {
  const snapshot = ngoSnapshot(ngo, donation.donorLat, donation.donorLng);
  const request = await DonationRequest.create({
    donation: donation._id,
    donorUserId: donation.donorUserId,
    donorName: donation.donorName,
    donorEmail: donation.donorEmail,
    donorPhone: donation.donorPhone,
    targetOrg: {
      source: "ngo",
      ngoId: ngo._id,
      orgName: ngo.orgName,
      orgType: "ngo",
      orgEmail: ngo.email,
      address: ngo.pickupAddress || "",
      city: ngo.city,
      phone: ngo.phone || "",
      lat: Number(ngo.lat),
      lng: Number(ngo.lng),
      verified: true,
    },
    foodName: donation.foodName,
    foodCategory: donation.foodCategory,
    quantity: donation.quantity,
    unit: donation.unit,
    foodType: donation.foodType,
    pickupAddress: donation.pickupAddress,
    city: donation.city,
    donorLat: donation.donorLat,
    donorLng: donation.donorLng,
    distanceKm: snapshot.distanceKm,
    requestType,
    message,
    status,
  });

  if (ngo.email) {
    await Notification.create({
      recipientEmail: ngo.email,
      recipientRole: "ngo",
      title: requestType === "need_check" ? "Food Needed?" : "Food Donation Suggestion",
      message,
      type: "request",
      relatedDonationId: donation._id,
      relatedRequestId: request._id,
    }).catch(() => {});
  }

  roleDb.recordNgoDonation({
    ngoId: ngo._id,
    orgName: ngo.orgName,
    donation,
    requestId: request._id,
    status,
    distanceKm: snapshot.distanceKm,
  }).catch(() => {});
  roleDb.updateNgoStats({
    ngoId: ngo._id,
    email: ngo.email,
    orgName: ngo.orgName,
    status,
    unit: donation.unit,
    quantity: donation.quantity,
  }).catch(() => {});

  return request;
}

// POST /api/donations — create food donation (restricted to Sriperumbudur & Kanchipuram)
router.post("/", async (req, res) => {
  try {
    const body = req.body || {};
    const {
      matchedReceiverId,
      selectedOrganization,
      sendRequest,
      ...rest
    } = body;

    const donorEmail = (req.authUser?.email || rest.donorEmail || "").toString().toLowerCase().trim();
    if (!donorEmail) {
      return res.status(400).json({ success: false, message: "Donor email is required." });
    }
    if (req.authUser?.role === "donor" && req.authUser.email?.toLowerCase() !== donorEmail) {
      return res.status(403).json({ success: false, message: "You can only create donations for your own account." });
    }

    const areaCheck = validateServiceArea({
      city: rest.city || rest.location || rest.serviceArea,
      address: rest.pickupAddress,
      lat: rest.donorLat,
      lng: rest.donorLng,
    });
    if (!areaCheck.valid) {
      return res.status(400).json({ success: false, message: areaCheck.message });
    }

    if ((rest.foodCondition || "").toString().toLowerCase() === "spoiled") {
      return res.status(400).json({ success: false, message: "Spoiled food cannot be donated." });
    }

    const unit = normalizeQuantityUnit(rest.unit || rest.quantityUnit);
    if (!unit || !QUANTITY_UNITS.includes(unit)) {
      return res.status(400).json({ success: false, message: "Quantity unit must be kg, Packets, Plates, or Boxes." });
    }

    const quantity = Number(rest.quantity ?? rest.foodQuantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return res.status(400).json({ success: false, message: "Quantity must be greater than zero." });
    }

    const cookedAt = validDate(rest.cookedAt || rest.preparedAt);
    if (!cookedAt) {
      return res.status(400).json({ success: false, message: "Food preparation date and time are required." });
    }
    if (cookedAt.getTime() > Date.now() + 5 * 60 * 1000) {
      return res.status(400).json({ success: false, message: "Food preparation time cannot be in the future." });
    }

    const foodName = (rest.foodName || rest.foodCategory || rest.foodItems?.[0]?.name || "").toString().trim();
    if (!foodName) {
      return res.status(400).json({ success: false, message: "Food type is required." });
    }

    const foodType = ["veg", "nonveg"].includes(rest.foodType) ? rest.foodType : "veg";
    const donorLat = rest.donorLat !== undefined ? Number(rest.donorLat) : areaCheck.lat;
    const donorLng = rest.donorLng !== undefined ? Number(rest.donorLng) : areaCheck.lng;
    const cleanCity = areaCheck.city;
    const isExternalOrg = selectedOrganization?.source === "google_places" ||
      ["temple", "hospital"].includes(selectedOrganization?.type);
    const wantsRequest = sendRequest === true || (selectedOrganization?.name && sendRequest !== false && !isExternalOrg);

    if (isExternalOrg && sendRequest === true) {
      return res.status(400).json({
        success: false,
        message: "Temples and hospitals cannot receive in-app donation requests. Contact them directly and confirm acceptance before travelling.",
      });
    }

    const baseDonation = {
      donorName: rest.donorName || req.authUser?.name || "Food Donor",
      donorEmail,
      donorPhone: rest.donorPhone || req.authUser?.phone || "",
      donorUserId: req.authUser?.id || rest.donorUserId || undefined,
      foodName,
      foodCategory: rest.foodCategory || foodName,
      foodItems: Array.isArray(rest.foodItems) && rest.foodItems.length
        ? rest.foodItems
        : [{ name: foodName, quantity, unit }],
      quantity,
      unit,
      foodType,
      foodCondition: "Fresh",
      cookedAt,
      pickupAddress: rest.pickupAddress,
      location: rest.location || cleanCity,
      city: cleanCity,
      landmark: rest.landmark || "",
      donorLat,
      donorLng,
      matchedReceiver: matchedReceiverId || undefined,
    };

    let donation;
    let createdRequests = [];
    let matchingRoute = "available";
    let status = "Available";
    let selectedSnapshot = null;

    if (wantsRequest && selectedOrganization?.name && !isExternalOrg) {
      const ngo = await findNgoByIdentifier({
        ngoId: selectedOrganization.ngoId,
        orgName: selectedOrganization.name,
        email: selectedOrganization.orgEmail,
      });

      if (!ngo) {
        return res.status(400).json({ success: false, message: "Only registered verified NGOs can receive donation requests." });
      }

      const evaluated = await evaluateNgos({
        donorLat,
        donorLng,
        quantity,
        unit,
        foodName,
        foodType,
        city: cleanCity,
        ngoQuery: { _id: ngo._id },
      });
      const match = evaluated[0];

      if (!match?.eligible) {
        const reasons = match?.matchReasons || {};
        const reason = !reasons.thresholdMet
          ? `Quantity must be greater than ${match?.requiredUnit ? "" : ""}the NGO threshold for ${unit}.`
          : !reasons.quantityMatches
            ? "The NGO's required quantity does not match this donation."
            : !reasons.foodCompatible
              ? "The food type is not suitable for this NGO."
              : "The NGO is not nearby enough.";
        return res.status(400).json({ success: false, message: reason });
      }

      selectedSnapshot = ngoSnapshot(match, donorLat, donorLng);
      donation = await Donation.create({
        ...baseDonation,
        selectedOrganization: selectedSnapshot,
        matchingRoute: "ngo",
        status: "Pending",
      });

      const request = await createDonationRequest({
        donation,
        ngo: match,
        requestType: "suggestion",
        message: `${donation.donorName} offered ${donation.quantity} ${donation.unit} of ${donation.foodName}. FoodShare matched this donation to your organization.`,
      });
      createdRequests = [request];
      status = "Pending";
      matchingRoute = "ngo";
    } else if (wantsRequest && !isExternalOrg) {
      if (!meetsNgoQuantityThreshold(quantity, unit)) {
        donation = await Donation.create({
          ...baseDonation,
          matchingRoute: "external",
          status: "Available",
        });
        await upsertDonorRecord(donation);
        roleDb.recordDonorDonation(donation).catch(() => {});
        return res.status(201).json({
          success: true,
          donation,
          matchingRoute: "external",
          status: "Available",
          message: `Quantity is below the NGO threshold for ${unit}. Use nearby temples or hospitals and contact them directly.`,
        });
      }

      const { suitable, nearby } = await findSuitableNgos({
        donorLat,
        donorLng,
        quantity,
        unit,
        foodName,
        foodType,
        city: cleanCity,
      });

      if (suitable.length > 0) {
        const best = suitable[0];
        selectedSnapshot = ngoSnapshot(best, donorLat, donorLng);
        donation = await Donation.create({
          ...baseDonation,
          selectedOrganization: selectedSnapshot,
          matchingRoute: "ngo",
          status: "Pending",
        });
        const request = await createDonationRequest({
          donation,
          ngo: best,
          requestType: "suggestion",
          message: `${donation.donorName} offered ${donation.quantity} ${donation.unit} of ${donation.foodName}. FoodShare matched this donation to your organization.`,
        });
        createdRequests = [request];
        status = "Pending";
        matchingRoute = "ngo";
      } else {
        donation = await Donation.create({
          ...baseDonation,
          matchingRoute: "ngo_enquiry",
          status: nearby.length ? "Pending" : "Available",
        });

        const targets = nearby.slice(0, 5);
        for (const ngo of targets) {
          const request = await createDonationRequest({
            donation,
            ngo,
            requestType: "need_check",
            message: `${donation.donorName} has ${donation.quantity} ${donation.unit} of ${donation.foodName} available. Do you currently need this food?`,
          });
          createdRequests.push(request);
        }

        status = createdRequests.length ? "Pending" : "Available";
        matchingRoute = "ngo_enquiry";
      }
    } else {
      donation = await Donation.create({
        ...baseDonation,
        selectedOrganization: isExternalOrg ? selectedOrganization : undefined,
        matchingRoute: isExternalOrg ? "external" : "available",
        status: "Available",
      });
    }

    await upsertDonorRecord(donation);
    roleDb.recordDonorDonation(donation).catch(() => {});

    res.status(201).json({
      success: true,
      donation,
      request: createdRequests[0] || null,
      requests: createdRequests,
      matchingRoute,
      status,
    });
  } catch (err) {
    console.error("Create donation error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/donations/my — donations for logged-in donor with linked requests
router.get("/my", async (req, res) => {
  try {
    const email = (req.authUser?.email || req.query.email || "").toString().toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ success: false, message: "Donor email is required." });
    }
    if (req.authUser?.role === "donor" && req.authUser.email?.toLowerCase() !== email) {
      return res.status(403).json({ success: false, message: "You can only view your own donations." });
    }

    const donations = await Donation.find({ donorEmail: email })
      .populate("matchedReceiver", "name type city address phone")
      .sort({ createdAt: -1 })
      .lean();

    const donationIds = donations.map(d => d._id);
    const requests = await DonationRequest.find({ donation: { $in: donationIds } })
      .sort({ createdAt: -1 })
      .lean();

    const reqByDonation = {};
    requests.forEach(r => {
      const k = String(r.donation);
      if (!reqByDonation[k]) reqByDonation[k] = [];
      reqByDonation[k].push(r);
    });

    const enriched = donations.map(d => ({
      ...d,
      requests: reqByDonation[String(d._id)] || [],
    }));

    res.json({ success: true, donations: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/donations — admin/NGO monitoring list (restricted to Sriperumbudur & Kanchipuram)
router.get("/", async (req, res) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ success: false, message: "Authentication required." });
    }
    if (!["admin", "ngo"].includes((req.authUser.role || "").toLowerCase())) {
      return res.status(403).json({ success: false, message: "Access denied for your role." });
    }

    const { status, city } = req.query;
    const filter = { city: buildCityRegex(city) };
    if (status) filter.status = status;

    const donations = await Donation.find(filter)
      .populate("matchedReceiver", "name type city address")
      .sort({ createdAt: -1 })
      .limit(200);
    res.json(donations);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PATCH /api/donations/:id/status — donor/admin lifecycle updates
router.patch("/:id/status", async (req, res) => {
  try {
    if (!req.authUser) {
      return res.status(401).json({ success: false, message: "Authentication required." });
    }

    const role = (req.authUser.role || "").toLowerCase();
    if (!["donor", "admin"].includes(role)) {
      return res.status(403).json({ success: false, message: "Only donors or admins can update donation status." });
    }

    const { status } = req.body;
    const allowedStatuses = ["Available", "Pending", "Rejected", "Completed", "Cancelled"];
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid donation status." });
    }

    const existing = await Donation.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Donation not found." });
    }
    if (role === "donor" && existing.donorEmail !== req.authUser.email?.toLowerCase()) {
      return res.status(403).json({ success: false, message: "You can only update your own donations." });
    }
    if (status === "Accepted") {
      return res.status(400).json({ success: false, message: "Accepted status is set only when an NGO accepts the donation." });
    }
    if (["Accepted", "Completed", "Cancelled"].includes(existing.status) && role !== "admin") {
      return res.status(409).json({ success: false, message: `Donation is already ${existing.status}.` });
    }

    const update = { status, updatedAt: new Date() };
    if (status === "Completed") update.completedAt = new Date();
    if (status === "Cancelled") update.cancelledAt = new Date();

    const donation = await Donation.findByIdAndUpdate(req.params.id, update, { new: true });

    if (status === "Cancelled") {
      const pendingReqs = await DonationRequest.find({ donation: donation._id, status: "Pending" });
      await DonationRequest.updateMany(
        { donation: donation._id, status: "Pending" },
        { $set: { status: "Cancelled", responseNote: "Cancelled by donor", respondedAt: new Date() } }
      );
      for (const pr of pendingReqs) {
        if (pr.targetOrg?.ngoId) {
          roleDb.recordNgoDonation({
            ngoId: pr.targetOrg.ngoId,
            orgName: pr.targetOrg.orgName,
            donation,
            requestId: pr._id,
            status: "Cancelled",
            responseNote: "Cancelled by donor",
          }).catch(() => {});
          roleDb.updateNgoStats({
            ngoId: pr.targetOrg.ngoId,
            email: pr.targetOrg.orgEmail,
            orgName: pr.targetOrg.orgName,
            status: "Cancelled",
          }).catch(() => {});
        }
        if (pr.targetOrg?.orgEmail) {
          await Notification.create({
            recipientEmail: pr.targetOrg.orgEmail,
            recipientRole: "ngo",
            title: "Donation Cancelled",
            message: `${donation.donorName} cancelled the donation of ${donation.foodName}.`,
            type: "cancelled",
            relatedDonationId: donation._id,
            relatedRequestId: pr._id,
          }).catch(() => {});
        }
      }
    }

    if (status === "Completed") {
      await DonationRequest.updateMany(
        { donation: donation._id, status: "Accepted" },
        { $set: { status: "Completed", completedAt: new Date() } }
      );
      if (donation.donorEmail) {
        await Notification.create({
          recipientEmail: donation.donorEmail,
          recipientRole: "donor",
          title: "Donation Handover Completed",
          message: `Handover for ${donation.foodName} (${donation.quantity} ${donation.unit}) has been marked Completed.`,
          type: "completed",
          relatedDonationId: donation._id,
        }).catch(() => {});
      }
    }

    roleDb.recordDonorDonation(donation).catch(() => {});
    res.json({ success: true, donation });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
