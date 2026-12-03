const express = require("express");
const Donation = require("../models/Donation");
const DonationRequest = require("../models/DonationRequest");
const Receiver = require("../models/Receiver");
const Donor = require("../models/Donor");
const NGO = require("../models/NGO");
const Notification = require("../models/Notification");
const { attachUserIfPresent } = require("../middleware/authMiddleware");
const { validateServiceArea, haversineKm, buildCityRegex } = require("../utils/locationGuard");

const router = express.Router();
router.use(attachUserIfPresent);

// POST /api/donations — create food donation (restricted to Sriperumbudur & Kanchipuram)
router.post("/", async (req, res) => {
  try {
    const {
      matchedReceiverId,
      selectedOrganization,
      sendRequest,
      ...rest
    } = req.body;

    // Enforce Sriperumbudur & Kanchipuram location restriction
    const areaCheck = validateServiceArea({
      city: rest.city || rest.location,
      address: rest.pickupAddress,
      lat: rest.donorLat,
      lng: rest.donorLng,
    });

    if (!areaCheck.valid) {
      return res.status(400).json({ success: false, message: areaCheck.message });
    }

    if ((rest.foodCondition || "").toLowerCase() === "spoiled") {
      return res.status(400).json({ success: false, message: "Spoiled food cannot be donated." });
    }

    const THRESHOLDS = { kg: 20, packets: 100, plates: 100, boxes: 100 };
    const unit = (rest.unit || "").toLowerCase();
    const qty = Number(rest.quantity) || 0;
    if (selectedOrganization?.type === "ngo" && qty <= (THRESHOLDS[unit] ?? 0)) {
      return res.status(400).json({ success: false, message: "Quantity below threshold; NGOs cannot be suggested." });
    }
    const donorLat = rest.donorLat !== undefined ? Number(rest.donorLat) : areaCheck.lat;
    const donorLng = rest.donorLng !== undefined ? Number(rest.donorLng) : areaCheck.lng;

    // Determine initial status:
    // If donor chose an organization and wants to send request immediately -> "Pending"
    // Otherwise -> "Available"
    const hasSelectedOrg = Boolean(selectedOrganization?.name || matchedReceiverId);
    const shouldSendRequest = sendRequest === true || (hasSelectedOrg && sendRequest !== false);
    const initialStatus = shouldSendRequest ? "Pending" : "Available";

    let orgSnapshot = selectedOrganization ? { ...selectedOrganization } : null;

    // If legacy matchedReceiverId was passed without selectedOrganization, hydrate from Receiver
    if (!orgSnapshot && matchedReceiverId) {
      const rec = await Receiver.findById(matchedReceiverId).lean().catch(() => null);
      if (rec) {
        orgSnapshot = {
          source: rec.type === "ngo" ? "receiver" : "receiver",
          receiverId: rec._id,
          name: rec.name,
          type: rec.type,
          address: rec.address,
          city: rec.city,
          phone: rec.phone || "",
          contact: rec.contact || "",
          lat: rec.lat,
          lng: rec.lng,
          distanceKm: haversineKm(donorLat, donorLng, rec.lat, rec.lng),
          verified: Boolean(rec.verified),
        };
      }
    }

    const donation = await Donation.create({
      ...rest,
      donorUserId: req.authUser?.id || rest.donorUserId || undefined,
      donorEmail: (rest.donorEmail || req.authUser?.email || "").toLowerCase().trim(),
      city: cleanCity,
      location: rest.location || cleanCity,
      donorLat,
      donorLng,
      matchedReceiver: matchedReceiverId || orgSnapshot?.receiverId || undefined,
      selectedOrganization: orgSnapshot || undefined,
      status: initialStatus,
    });

    // Upsert donor record in Donor collection
    if (donation.donorEmail) {
      try {
        await Donor.findOneAndUpdate(
          { email: donation.donorEmail },
          {
            $setOnInsert: {
              name: donation.donorName || "Food Donor",
              password: "Donor@User2024!",
              phone: donation.donorPhone || "9876543210",
              city: cleanCity,
              address: donation.pickupAddress || "",
              role: "donor",
            },
            $inc: { donationsCount: 1 },
          },
          { upsert: true, new: true }
        );
      } catch (donorErr) {
        console.warn("Could not upsert donor collection record:", donorErr.message);
      }
    }

    // Stage 1: auto-enquiry to nearby verified NGOs when no direct match
    let createdEnquiries = [];
    if (shouldSendRequest && !orgSnapshot) {
      const THRESHOLDS = { kg: 20, packets: 100, plates: 100, boxes: 100 };
      const unit = (rest.unit || "kg").toLowerCase();
      const qty = Number(rest.quantity) || 0;
      const isHighVolume = qty > (THRESHOLDS[unit] ?? 0);
      const isSpoiled = (rest.foodCondition || "").toLowerCase() === "spoiled";
      if (isHighVolume && !isSpoiled) {
        const ngos = await NGO.find({ verified: true }).lean().catch(() => []);
        const nearby = ngos
          .map(n => ({ ...n, distanceKm: haversineKm(donorLat, donorLng, n.lat, n.lng) }))
          .filter(n => n.distanceKm <= 30)
          .filter(n => !n.foodType || n.foodType === rest.foodType || rest.foodType === "veg")
          .filter(n => !n.foodQuantity || n.foodQuantity <= qty)
          .sort((a, b) => a.distanceKm - b.distanceKm)
          .slice(0, 5);
        for (const n of nearby) {
          const exists = await DonationRequest.findOne({ donation: donation._id, "targetOrg.ngoId": n._id }).lean();
          if (exists) continue;
          const r = await DonationRequest.create({
            donation: donation._id,
            donorUserId: donation.donorUserId,
            donorName: donation.donorName,
            donorEmail: donation.donorEmail,
            donorPhone: donation.donorPhone,
            targetOrg: {
              source: "ngo",
              ngoId: n._id,
              orgName: n.orgName,
              orgType: "ngo",
              orgEmail: n.email,
              address: n.pickupAddress || "",
              city: n.city,
              phone: n.phone,
              lat: n.lat,
              lng: n.lng,
              verified: true,
            },
            foodName: donation.foodName,
            quantity: donation.quantity,
            unit: donation.unit,
            foodType: donation.foodType,
            pickupAddress: donation.pickupAddress,
            city: cleanCity,
            donorLat,
            donorLng,
            distanceKm: n.distanceKm,
            status: "Pending",
          });
          createdEnquiries.push(r);
        }
      }
    }

    let createdRequest = null;
    if (shouldSendRequest && orgSnapshot?.name) {
      // Find matching NGO email if registered NGO
      let orgEmail = orgSnapshot.orgEmail || "";
      let ngoId = orgSnapshot.ngoId || undefined;
      if (!ngoId && orgSnapshot.type === "ngo") {
        const matchedNgo = await NGO.findOne({
          orgName: { $regex: new RegExp(`^${orgSnapshot.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
        }).lean().catch(() => null);
        if (matchedNgo) {
          ngoId = matchedNgo._id;
          orgEmail = matchedNgo.email;
        }
      }

      const dist = orgSnapshot.distanceKm !== undefined
        ? Number(orgSnapshot.distanceKm)
        : orgSnapshot.lat && orgSnapshot.lng
          ? haversineKm(donorLat, donorLng, orgSnapshot.lat, orgSnapshot.lng)
          : 0;

      createdRequest = await DonationRequest.create({
        donation: donation._id,
        donorUserId: donation.donorUserId,
        donorName: donation.donorName,
        donorEmail: donation.donorEmail,
        donorPhone: donation.donorPhone,
        targetOrg: {
          source: orgSnapshot.source === "google_places" ? "google_places" : ngoId ? "ngo" : "receiver",
          ngoId,
          receiverId: orgSnapshot.receiverId || matchedReceiverId || undefined,
          placeId: orgSnapshot.placeId || "",
          orgName: orgSnapshot.name,
          orgType: orgSnapshot.type || "ngo",
          orgEmail,
          address: orgSnapshot.address || "",
          city: orgSnapshot.city || cleanCity,
          phone: orgSnapshot.phone || "",
          lat: orgSnapshot.lat,
          lng: orgSnapshot.lng,
          verified: Boolean(orgSnapshot.verified),
        },
        foodName: donation.foodName,
        quantity: donation.quantity,
        unit: donation.unit,
        foodType: donation.foodType,
        pickupAddress: donation.pickupAddress,
        city: cleanCity,
        donorLat,
        donorLng,
        distanceKm: dist,
        status: "Pending",
      });

      if (orgEmail) {
        await Notification.create({
          recipientEmail: orgEmail,
          recipientRole: "ngo",
          title: "New Food Donation Request",
          message: `${donation.donorName} sent a request for ${donation.quantity} ${donation.unit} of ${donation.foodName} (${dist} km away).`,
          type: "request",
          relatedDonationId: donation._id,
          relatedRequestId: createdRequest._id,
        }).catch(() => {});
      }
    }

    res.status(201).json({ success: true, donation, request: createdRequest, enquiries: createdEnquiries });
  } catch (err) {
    console.error("Create donation error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/donations/my — donations for logged-in donor with linked requests
router.get("/my", async (req, res) => {
  try {
    const email = (req.authUser?.email || req.query.email || "").toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ success: false, message: "Donor email is required." });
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

// GET /api/donations — list donations (filtered to Sriperumbudur & Kanchipuram)
router.get("/", async (req, res) => {
  try {
    const { status, city } = req.query;
    const filter = { city: buildCityRegex(city) };
    if (status) filter.status = status;

    const donations = await Donation.find(filter)
      .populate("matchedReceiver", "name type city address")
      .sort({ createdAt: -1 })
      .limit(50);
    res.json(donations);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// PATCH /api/donations/:id/status — update status (Available, Pending, Accepted, Rejected, Completed, Cancelled)
router.patch("/:id/status", async (req, res) => {
  try {
    const { status } = req.body;
    const allowedStatuses = [
      "Available", "Pending", "Accepted", "Rejected", "Completed", "Cancelled",
      "posted", "assigned", "accepted", "collected", "served", "expired",
    ];
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid donation status." });
    }

    const existing = await Donation.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Donation not found." });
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

    res.json({ success: true, donation });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
