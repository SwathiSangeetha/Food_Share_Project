const express = require("express");
const Donation = require("../models/Donation");
const DonationRequest = require("../models/DonationRequest");
const NGO = require("../models/NGO");
const Receiver = require("../models/Receiver");
const Notification = require("../models/Notification");
const { attachUserIfPresent, requireRoles } = require("../middleware/authMiddleware");
const { haversineKm, validateServiceArea, SERVICE_CENTERS } = require("../utils/locationGuard");
const { findNgoByIdentifier } = require("../utils/ngoMatcher");
const roleDb = require("../utils/roleDatabases");

const router = express.Router();
router.use(attachUserIfPresent);

// ── POST /api/donation-requests — Donor sends a donation request to an organization ──
router.post("/", async (req, res) => {
  try {
    const { donationId, targetOrg } = req.body;

    if (!donationId || !targetOrg?.orgName || !targetOrg?.orgType) {
      return res.status(400).json({
        success: false,
        message: "donationId and target organization details (orgName, orgType) are required.",
      });
    }

    const donation = await Donation.findById(donationId);
    if (!donation) {
      return res.status(404).json({ success: false, message: "Donation not found." });
    }

    // Ensure donor owns this donation if authUser is donor
    if (req.authUser?.role === "donor" && donation.donorEmail !== req.authUser.email.toLowerCase()) {
      return res.status(403).json({ success: false, message: "You can only send requests for your own donations." });
    }

    // Prevent requesting an already accepted/completed/cancelled donation
    if (["Accepted", "Completed", "Cancelled"].includes(donation.status)) {
      return res.status(409).json({
        success: false,
        message: `Cannot send request because this donation is already ${donation.status}.`,
      });
    }

    // Validate target organization is inside Sriperumbudur or Kanchipuram
    const areaCheck = validateServiceArea({
      city: targetOrg.city || donation.city,
      address: targetOrg.address,
      lat: targetOrg.lat,
      lng: targetOrg.lng,
    });
    if (!areaCheck.valid) {
      return res.status(400).json({ success: false, message: areaCheck.message });
    }

    if (targetOrg.source === "google_places" || ["temple", "hospital"].includes(targetOrg.orgType)) {
      return res.status(400).json({
        success: false,
        message: "Temples and hospitals are external contacts only. Contact them directly; no in-app donation request can be sent.",
      });
    }

    // Prevent duplicate Pending request to the same org for the same donation
    const dupFilter = {
      donation: donation._id,
      status: "Pending",
      "targetOrg.orgName": { $regex: new RegExp(`^${targetOrg.orgName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
    };
    const existingPending = await DonationRequest.findOne(dupFilter);
    if (existingPending) {
      return res.status(409).json({
        success: false,
        message: `A pending donation request has already been sent to ${targetOrg.orgName}.`,
      });
    }

    // Lookup registered verified NGO email if possible
    let orgEmail = (targetOrg.orgEmail || "").toLowerCase().trim();
    let ngoId = targetOrg.ngoId || undefined;
    const wantsNgoTarget = targetOrg.source === "ngo" || targetOrg.orgType === "ngo" || targetOrg.ngoId;
    if (wantsNgoTarget) {
      const ngoRecord = await findNgoByIdentifier({
        ngoId: targetOrg.ngoId,
        email: targetOrg.orgEmail,
        orgName: targetOrg.orgName,
      });
      if (!ngoRecord) {
        return res.status(404).json({ success: false, message: "Registered NGO not found for this request." });
      }
      if (!ngoRecord.verified) {
        return res.status(403).json({ success: false, message: "Only verified NGOs can receive donation requests." });
      }
      ngoId = ngoRecord._id;
      orgEmail = ngoRecord.email;
      targetOrg.orgEmail = orgEmail;
    }

    const donorLat = donation.donorLat || SERVICE_CENTERS[areaCheck.city]?.lat || 12.8342;
    const donorLng = donation.donorLng || SERVICE_CENTERS[areaCheck.city]?.lng || 79.7036;
    const targetLat = targetOrg.lat !== undefined ? Number(targetOrg.lat) : areaCheck.lat;
    const targetLng = targetOrg.lng !== undefined ? Number(targetOrg.lng) : areaCheck.lng;
    const distanceKm = haversineKm(donorLat, donorLng, targetLat, targetLng);

    const request = await DonationRequest.create({
      donation: donation._id,
      donorUserId: donation.donorUserId || req.authUser?.id,
      donorName: donation.donorName,
      donorEmail: donation.donorEmail,
      donorPhone: donation.donorPhone,
      targetOrg: {
        source: targetOrg.source || (ngoId ? "ngo" : "receiver"),
        ngoId,
        receiverId: targetOrg.receiverId || undefined,
        placeId: targetOrg.placeId || "",
        orgName: targetOrg.orgName,
        orgType: targetOrg.orgType,
        orgEmail,
        address: targetOrg.address || "",
        city: areaCheck.city,
        phone: targetOrg.phone || "",
        lat: targetLat,
        lng: targetLng,
        verified: wantsNgoTarget ? true : Boolean(targetOrg.verified),
      },
      foodName: donation.foodName,
      foodCategory: donation.foodCategory || "",
      quantity: donation.quantity,
      unit: donation.unit,
      foodType: donation.foodType,
      pickupAddress: donation.pickupAddress,
      city: donation.city,
      donorLat,
      donorLng,
      distanceKm,
      status: "Pending",
    });

    // Update donation status to Pending if it was Available or Rejected
    await Donation.findByIdAndUpdate(donation._id, {
      status: "Pending",
      selectedOrganization: {
        source: targetOrg.source || (ngoId ? "ngo" : "receiver"),
        ngoId,
        receiverId: targetOrg.receiverId || undefined,
        placeId: targetOrg.placeId || "",
        name: targetOrg.orgName,
        type: targetOrg.orgType,
        address: targetOrg.address || "",
        city: areaCheck.city,
        phone: targetOrg.phone || "",
        lat: targetLat,
        lng: targetLng,
        distanceKm,
        verified: Boolean(targetOrg.verified),
      },
      updatedAt: new Date(),
    });

    if (ngoId) {
      roleDb.recordNgoDonation({
        ngoId,
        orgName: targetOrg.orgName,
        donation,
        requestId: request._id,
        status: "Pending",
        distanceKm,
      }).catch(() => {});
      roleDb.updateNgoStats({
        ngoId,
        email: orgEmail,
        orgName: targetOrg.orgName,
        status: "Pending",
        unit: donation.unit,
        quantity: donation.quantity,
      }).catch(() => {});
    }
    roleDb.recordDonorDonation(donation).catch(() => {});

    // Notify target organization if registered with an email
    if (orgEmail) {
      await Notification.create({
        recipientEmail: orgEmail,
        recipientRole: "ngo",
        title: "New Food Donation Request",
        message: `${donation.donorName} wants to donate ${donation.quantity} ${donation.unit} of ${donation.foodName} (${distanceKm} km away).`,
        type: "request",
        relatedDonationId: donation._id,
        relatedRequestId: request._id,
      }).catch(() => {});
    }

    res.status(201).json({ success: true, request });
  } catch (err) {
    console.error("Create donation request error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── GET /api/donation-requests/donor — Donor tracks all sent requests ──
router.get("/donor", async (req, res) => {
  try {
    const email = (req.authUser?.email || req.query.email || "").toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ success: false, message: "Donor email is required." });
    }

    const requests = await DonationRequest.find({ donorEmail: email })
      .populate("donation", "foodName quantity unit foodType pickupAddress city status cookedAt acceptedBy")
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, requests });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── GET /api/donation-requests/ngo — NGO views requests sent to it + Available donations pool ──
router.get("/ngo", async (req, res) => {
  try {
    const authUser = req.authUser;
    const ngoEmail = (authUser?.email || req.query.email || "").toLowerCase().trim();
    const orgName = (authUser?.orgName || req.query.orgName || "").trim();
    const userRole = (authUser?.role || req.query.role || "").toLowerCase();

    if (authUser && !["ngo", "admin"].includes(userRole)) {
      return res.status(403).json({ success: false, message: "Only NGOs or Admins can view NGO donation requests." });
    }

    // Lookup NGO coordinates if available
    let ngoRecord = null;
    if (ngoEmail) {
      ngoRecord = await NGO.findOne({ email: ngoEmail }).lean().catch(() => null);
    }
    if (!ngoRecord && orgName) {
      ngoRecord = await NGO.findOne({ orgName: { $regex: new RegExp(`^${orgName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") } }).lean().catch(() => null);
    }

    const ngoCity = ngoRecord?.city || authUser?.city || "Kanchipuram";
    const ngoLat = ngoRecord?.lat || SERVICE_CENTERS[ngoCity]?.lat || 12.8342;
    const ngoLng = ngoRecord?.lng || SERVICE_CENTERS[ngoCity]?.lng || 79.7036;
    const isVerifiedNgo = userRole === "admin" || !ngoRecord || Boolean(ngoRecord.verified);

    // Build filter for requests targeted at this NGO (Admins see all NGO/org requests)
    let requestFilter = {};
    if (userRole !== "admin") {
      const orConditions = [];
      if (ngoRecord?._id) orConditions.push({ "targetOrg.ngoId": ngoRecord._id });
      if (ngoEmail) orConditions.push({ "targetOrg.orgEmail": ngoEmail });
      if (orgName || ngoRecord?.orgName) {
        const nameToMatch = orgName || ngoRecord.orgName;
        orConditions.push({
          "targetOrg.orgName": { $regex: new RegExp(nameToMatch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
        });
      }
      if (orConditions.length > 0) {
        requestFilter.$or = orConditions;
      } else {
        requestFilter["targetOrg.orgType"] = "ngo";
      }
    }

    const directRequests = await DonationRequest.find(requestFilter)
      .populate("donation", "foodName foodItems quantity unit foodType pickupAddress city status cookedAt acceptedBy donorLat donorLng")
      .sort({ createdAt: -1 })
      .lean();

    // Available donations pool in Sriperumbudur & Kanchipuram ONLY
    // Excludes Accepted, Completed, Cancelled, Rejected donations (and anything already accepted!)
    const availableFilter = {
      status: { $in: ["Available", "posted"] },
      "acceptedBy.acceptedAt": { $exists: false },
      matchingRoute: { $ne: "external" },
    };
    if (ngoRecord?._id) {
      availableFilter["rejections.ngoId"] = { $ne: ngoRecord._id };
    }
    const availableRaw = isVerifiedNgo
      ? await Donation.find(availableFilter).sort({ createdAt: -1 }).lean()
      : [];

    const availableDonations = availableRaw.map(d => {
      const dLat = d.donorLat || SERVICE_CENTERS[d.city]?.lat || 12.8342;
      const dLng = d.donorLng || SERVICE_CENTERS[d.city]?.lng || 79.7036;
      return {
        ...d,
        distanceKm: haversineKm(ngoLat, ngoLng, dLat, dLng),
      };
    });

    res.json({
      success: true,
      ngoInfo: {
        orgName: ngoRecord?.orgName || orgName || authUser?.name || "NGO Partner",
        city: ngoCity,
        lat: ngoLat,
        lng: ngoLng,
        verified: Boolean(ngoRecord?.verified),
      },
      requests: directRequests,
      availableDonations,
    });
  } catch (err) {
    console.error("NGO view donations error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── PATCH /api/donation-requests/:id/respond — NGO Accepts or Rejects a request ──
router.patch("/:id/respond", async (req, res) => {
  try {
    const { action, responseNote = "" } = req.body;
    if (!["accept", "reject"].includes(action)) {
      return res.status(400).json({ success: false, message: "action must be 'accept' or 'reject'." });
    }

    if (req.authUser && !["ngo", "admin"].includes((req.authUser.role || "").toLowerCase())) {
      return res.status(403).json({ success: false, message: "Only NGOs or Admins can accept/reject requests." });
    }

    const request = await DonationRequest.findById(req.params.id);
    if (!request) {
      return res.status(404).json({ success: false, message: "Donation request not found." });
    }

    if (request.status !== "Pending") {
      return res.status(409).json({
        success: false,
        message: `This request is already ${request.status}.`,
      });
    }

    const responderName = req.authUser?.orgName || req.authUser?.name || request.targetOrg.orgName;
    const responderEmail = req.authUser?.email || request.targetOrg.orgEmail || "";

    if (action === "accept") {
      let verifiedNgo = null;
      if (req.authUser?.role === "ngo") {
        verifiedNgo = await findNgoByIdentifier({
          ngoId: req.authUser.id,
          email: req.authUser.email,
          orgName: req.authUser.orgName,
        });
        if (!verifiedNgo?.verified) {
          return res.status(403).json({ success: false, message: "Only verified NGOs can accept donations." });
        }
        if (request.targetOrg.ngoId && String(request.targetOrg.ngoId) !== String(verifiedNgo._id)) {
          return res.status(403).json({ success: false, message: "This donation request is not assigned to your organization." });
        }
      }
      const claimedDonation = await Donation.findOneAndUpdate(
        {
          _id: request.donation,
          status: { $in: ["Available", "Pending", "posted", "assigned"] },
        },
        {
          $set: {
            status: "Accepted",
            acceptedBy: {
              requestId: request._id,
              orgName: request.targetOrg.orgName,
              orgType: request.targetOrg.orgType,
              orgEmail: responderEmail,
              address: request.targetOrg.address || verifiedNgo?.pickupAddress || "",
              phone: request.targetOrg.phone || verifiedNgo?.phone || "",
              contact: verifiedNgo?.name || request.targetOrg.orgName,
              ngoId: request.targetOrg.ngoId || verifiedNgo?._id || undefined,
              receiverId: request.targetOrg.receiverId || undefined,
              placeId: request.targetOrg.placeId || "",
              acceptedAt: new Date(),
            },
            updatedAt: new Date(),
          },
        },
        { new: true }
      );

      if (!claimedDonation) {
        // Another organization already claimed it! Mark this request Cancelled.
        request.status = "Cancelled";
        request.responseNote = "Donation was already accepted by another organization.";
        request.respondedAt = new Date();
        await request.save();
        return res.status(409).json({
          success: false,
          message: "This donation has already been accepted by another organization.",
        });
      }

      request.status = "Accepted";
      request.responseNote = responseNote || "Accepted by organization.";
      request.respondedBy = responderName;
      request.respondedAt = new Date();
      await request.save();

      // Cancel all OTHER pending requests for the same donation so it cannot be accepted twice
      await DonationRequest.updateMany(
        {
          donation: request.donation,
          _id: { $ne: request._id },
          status: "Pending",
        },
        {
          $set: {
            status: "Cancelled",
            responseNote: `Accepted by ${request.targetOrg.orgName}`,
            respondedAt: new Date(),
          },
        }
      );

      if (request.targetOrg.receiverId) {
        const today = new Date().toISOString().split("T")[0];
        await Receiver.findByIdAndUpdate(request.targetOrg.receiverId, {
          servedToday: true,
          lastServedDate: today,
          inNeed: false,
        }).catch(() => {});
      }

      // Notify Donor
      await Notification.create({
        recipientEmail: request.donorEmail,
        recipientRole: "donor",
        title: "Donation Accepted!",
        message: `${request.targetOrg.orgName} accepted your donation of ${request.quantity} ${request.unit} of ${request.foodName}. Please coordinate pickup/handover.`,
        type: "accepted",
        relatedDonationId: request.donation,
        relatedRequestId: request._id,
      }).catch(() => {});

      if (request.targetOrg.ngoId || verifiedNgo?._id) {
        const ngoId = request.targetOrg.ngoId || verifiedNgo?._id;
        roleDb.recordNgoDonation({
          ngoId,
          orgName: request.targetOrg.orgName,
          donation: claimedDonation,
          requestId: request._id,
          status: "Accepted",
          responseNote: request.responseNote,
        }).catch(() => {});
        roleDb.updateNgoStats({
          ngoId,
          email: request.targetOrg.orgEmail || responderEmail,
          orgName: request.targetOrg.orgName,
          status: "Accepted",
          unit: claimedDonation.unit,
          quantity: claimedDonation.quantity,
        }).catch(() => {});
      }
      roleDb.recordDonorDonation(claimedDonation).catch(() => {});

      return res.json({
        success: true,
        message: "Donation request accepted.",
        request,
        donation: claimedDonation,
      });
    }

    // action === "reject"
    request.status = "Rejected";
    request.responseNote = responseNote || "Declined by organization.";
    request.respondedBy = responderName;
    request.respondedAt = new Date();
    await request.save();

    // Check if there are other Pending requests for this donation
    const otherPending = await DonationRequest.countDocuments({
      donation: request.donation,
      status: "Pending",
    });

    if (otherPending === 0) {
      await Donation.findOneAndUpdate(
        { _id: request.donation, status: "Pending" },
        { $set: { status: "Rejected", updatedAt: new Date() } }
      );
    }

    // Notify Donor
    await Notification.create({
      recipientEmail: request.donorEmail,
      recipientRole: "donor",
      title: "Donation Request Declined",
      message: `${request.targetOrg.orgName} could not accept ${request.foodName} right now.${responseNote ? ` Note: ${responseNote}` : " You can send this donation to another nearby organization."}`,
      type: "rejected",
      relatedDonationId: request.donation,
      relatedRequestId: request._id,
    }).catch(() => {});

    return res.json({
      success: true,
      message: "Donation request rejected.",
      request,
    });
  } catch (err) {
    console.error("Respond donation request error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── POST /api/donation-requests/accept-available/:donationId — NGO claims an Available donation ──
router.post("/accept-available/:donationId", async (req, res) => {
  try {
    if (req.authUser && !["ngo", "admin"].includes((req.authUser.role || "").toLowerCase())) {
      return res.status(403).json({ success: false, message: "Only NGOs or Admins can accept donations." });
    }

    const ngoRecord = await findNgoByIdentifier({
      ngoId: req.authUser?.id,
      email: req.authUser?.email || req.body.ngoEmail,
      orgName: req.authUser?.orgName || req.body.orgName,
    });
    if ((req.authUser?.role || "").toLowerCase() === "ngo") {
      if (!ngoRecord?.verified) {
        return res.status(403).json({ success: false, message: "Only verified NGOs can accept donations." });
      }
    }
    const ngoEmail = (ngoRecord?.email || req.authUser?.email || req.body.ngoEmail || "").toLowerCase().trim();
    const orgName = ngoRecord?.orgName || req.authUser?.orgName || req.body.orgName || req.authUser?.name || "Verified NGO";
    const ngoCity = ngoRecord?.city || req.authUser?.city || "Kanchipuram";
    const ngoLat = ngoRecord?.lat || SERVICE_CENTERS[ngoCity]?.lat || 12.8342;
    const ngoLng = ngoRecord?.lng || SERVICE_CENTERS[ngoCity]?.lng || 79.7036;

    const claimFilter = {
      _id: req.params.donationId,
      status: { $in: ["Available", "posted"] },
      matchingRoute: { $ne: "external" },
    };
    if (ngoRecord?._id) claimFilter["rejections.ngoId"] = { $ne: ngoRecord._id };

    // Atomically lock Available donation
    const claimedDonation = await Donation.findOneAndUpdate(
      claimFilter,
      {
        $set: {
          status: "Accepted",
          acceptedBy: {
            orgName,
            orgType: "ngo",
            orgEmail: ngoEmail,
            address: ngoRecord?.pickupAddress || "",
            phone: ngoRecord?.phone || req.authUser?.phone || "",
            contact: ngoRecord?.name || orgName,
            ngoId: ngoRecord?._id || undefined,
            acceptedAt: new Date(),
          },
          updatedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!claimedDonation) {
      return res.status(409).json({
        success: false,
        message: "This donation is no longer available or was already accepted by another organization.",
      });
    }

    const dist = claimedDonation.donorLat && claimedDonation.donorLng
      ? haversineKm(ngoLat, ngoLng, claimedDonation.donorLat, claimedDonation.donorLng)
      : 0;

    const request = await DonationRequest.create({
      donation: claimedDonation._id,
      donorUserId: claimedDonation.donorUserId,
      donorName: claimedDonation.donorName,
      donorEmail: claimedDonation.donorEmail,
      donorPhone: claimedDonation.donorPhone,
      targetOrg: {
        source: "ngo",
        ngoId: ngoRecord?._id || undefined,
        orgName,
        orgType: "ngo",
        orgEmail: ngoEmail,
        address: ngoRecord?.pickupAddress || "",
        city: ngoCity,
        phone: ngoRecord?.phone || req.authUser?.phone || "",
        lat: ngoLat,
        lng: ngoLng,
        verified: Boolean(ngoRecord?.verified),
      },
      foodName: claimedDonation.foodName,
      quantity: claimedDonation.quantity,
      unit: claimedDonation.unit,
      foodType: claimedDonation.foodType,
      pickupAddress: claimedDonation.pickupAddress,
      city: claimedDonation.city,
      donorLat: claimedDonation.donorLat,
      donorLng: claimedDonation.donorLng,
      distanceKm: dist,
      status: "Accepted",
      respondedBy: orgName,
      respondedAt: new Date(),
    });

    await Donation.findByIdAndUpdate(claimedDonation._id, {
      "acceptedBy.requestId": request._id,
    });

    // Notify donor
    await Notification.create({
      recipientEmail: claimedDonation.donorEmail,
      recipientRole: "donor",
      title: "Available Donation Accepted!",
      message: `${orgName} accepted your available donation of ${claimedDonation.quantity} ${claimedDonation.unit} of ${claimedDonation.foodName}.`,
      type: "accepted",
      relatedDonationId: claimedDonation._id,
      relatedRequestId: request._id,
    }).catch(() => {});

    if (ngoRecord?._id) {
      roleDb.recordNgoDonation({
        ngoId: ngoRecord._id,
        orgName,
        donation: claimedDonation,
        requestId: request._id,
        status: "Accepted",
      }).catch(() => {});
      roleDb.updateNgoStats({
        ngoId: ngoRecord._id,
        email: ngoEmail,
        orgName,
        status: "Accepted",
        unit: claimedDonation.unit,
        quantity: claimedDonation.quantity,
      }).catch(() => {});
    }
    roleDb.recordDonorDonation(claimedDonation).catch(() => {});

    res.json({ success: true, message: "Donation accepted!", request, donation: claimedDonation });
  } catch (err) {
    console.error("Accept available error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── POST /api/donation-requests/reject-available/:donationId — NGO declines an Available donation ──
router.post("/reject-available/:donationId", async (req, res) => {
  try {
    const role = (req.authUser?.role || "").toLowerCase();
    if (!["ngo", "admin"].includes(role)) {
      return res.status(403).json({ success: false, message: "Only NGOs or Admins can reject donations." });
    }

    const ngoRecord = await findNgoByIdentifier({
      ngoId: req.authUser?.id,
      email: req.authUser?.email || req.body.ngoEmail,
      orgName: req.authUser?.orgName || req.body.orgName,
    });
    if (role === "ngo" && !ngoRecord?.verified) {
      return res.status(403).json({ success: false, message: "Only verified NGOs can respond to donations." });
    }
    if (role === "ngo" && !ngoRecord?._id) {
      return res.status(403).json({ success: false, message: "NGO profile not found." });
    }

    const donation = await Donation.findById(req.params.donationId);
    if (!donation) {
      return res.status(404).json({ success: false, message: "Donation not found." });
    }
    if (donation.status !== "Available" && donation.status !== "posted") {
      return res.status(409).json({ success: false, message: `Donation is already ${donation.status}.` });
    }
    if (donation.matchingRoute === "external") {
      return res.status(400).json({ success: false, message: "External temple/hospital listings cannot be accepted through FoodShare." });
    }
    if (ngoRecord?._id && (donation.rejections || []).some(r => String(r.ngoId) === String(ngoRecord._id))) {
      return res.status(409).json({ success: false, message: "Your organization already declined this donation." });
    }

    const orgName = ngoRecord?.orgName || req.authUser?.orgName || req.authUser?.name || "NGO";
    const orgEmail = ngoRecord?.email || req.authUser?.email || "";
    const responseNote = req.body.responseNote || "Not needed by this organization.";

    if (ngoRecord?._id) {
      await Donation.findByIdAndUpdate(donation._id, {
        $push: {
          rejections: {
            ngoId: ngoRecord._id,
            orgName,
            orgEmail,
            rejectedAt: new Date(),
            reason: responseNote,
          },
        },
      });
    }

    const request = await DonationRequest.create({
      donation: donation._id,
      donorUserId: donation.donorUserId,
      donorName: donation.donorName,
      donorEmail: donation.donorEmail,
      donorPhone: donation.donorPhone,
      targetOrg: {
        source: "ngo",
        ngoId: ngoRecord?._id,
        orgName,
        orgType: "ngo",
        orgEmail,
        address: ngoRecord?.pickupAddress || "",
        city: ngoRecord?.city || donation.city,
        phone: ngoRecord?.phone || "",
        lat: ngoRecord?.lat,
        lng: ngoRecord?.lng,
        verified: Boolean(ngoRecord?.verified),
      },
      foodName: donation.foodName,
      foodCategory: donation.foodCategory || "",
      quantity: donation.quantity,
      unit: donation.unit,
      foodType: donation.foodType,
      pickupAddress: donation.pickupAddress,
      city: donation.city,
      donorLat: donation.donorLat,
      donorLng: donation.donorLng,
      distanceKm: ngoRecord?.lat && donation.donorLat
        ? haversineKm(ngoRecord.lat, ngoRecord.lng, donation.donorLat, donation.donorLng)
        : 0,
      requestType: "need_check",
      message: "NGO reviewed an available donation and declined it.",
      status: "Rejected",
      respondedBy: orgName,
      respondedAt: new Date(),
      responseNote,
    });

    if (ngoRecord?._id) {
      roleDb.recordNgoDonation({
        ngoId: ngoRecord._id,
        orgName,
        donation,
        requestId: request._id,
        status: "Rejected",
        responseNote,
      }).catch(() => {});
      roleDb.updateNgoStats({
        ngoId: ngoRecord._id,
        email: orgEmail,
        orgName,
        status: "Rejected",
      }).catch(() => {});
    }

    await Notification.create({
      recipientEmail: donation.donorEmail,
      recipientRole: "donor",
      title: "Donation Declined by NGO",
      message: `${orgName} declined your available donation of ${donation.foodName}. It remains available for other verified NGOs.`,
      type: "rejected",
      relatedDonationId: donation._id,
      relatedRequestId: request._id,
    }).catch(() => {});

    res.json({ success: true, message: "Donation rejected by your organization.", request });
  } catch (err) {
    console.error("Reject available error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── PATCH /api/donation-requests/:id/complete — Mark handover Completed ──
router.patch("/:id/complete", async (req, res) => {
  try {
    const request = await DonationRequest.findById(req.params.id);
    if (!request) {
      return res.status(404).json({ success: false, message: "Donation request not found." });
    }

    if (request.status !== "Accepted") {
      return res.status(400).json({
        success: false,
        message: "Only Accepted donations can be marked Completed.",
      });
    }

    const now = new Date();
    request.status = "Completed";
    request.completedAt = now;
    await request.save();

    await Donation.findByIdAndUpdate(request.donation, {
      status: "Completed",
      completedAt: now,
      updatedAt: now,
    });

    await Notification.create({
      recipientEmail: request.donorEmail,
      recipientRole: "donor",
      title: "Food Handover Completed!",
      message: `Your donation of ${request.foodName} to ${request.targetOrg.orgName} has been marked Completed. Thank you!`,
      type: "completed",
      relatedDonationId: request.donation,
      relatedRequestId: request._id,
    }).catch(() => {});

    if (request.targetOrg?.orgEmail) {
      await Notification.create({
        recipientEmail: request.targetOrg.orgEmail,
        recipientRole: "ngo",
        title: "Food Handover Completed",
        message: `Handover for ${request.foodName} from ${request.donorName} is Completed.`,
        type: "completed",
        relatedDonationId: request.donation,
        relatedRequestId: request._id,
      }).catch(() => {});
    }

    res.json({ success: true, message: "Donation marked Completed.", request });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
