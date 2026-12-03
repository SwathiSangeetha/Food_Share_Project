const express = require("express");
const Donor = require("../models/Donor");
const NGO = require("../models/NGO");
const Donation = require("../models/Donation");
const DonationRequest = require("../models/DonationRequest");
const FoodRequirement = require("../models/FoodRequirement");
const Certificate = require("../models/Certificate");
const { requireRoles } = require("../middleware/authMiddleware");
const roleDb = require("../utils/roleDatabases");

const router = express.Router();
router.use(requireRoles("admin"));

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

router.get("/overview", async (req, res) => {
  try {
    const [
      donorCount,
      ngoCount,
      verifiedNgoCount,
      pendingNgoCount,
      donationCount,
      pendingDonationCount,
      acceptedDonationCount,
      requestCount,
      pendingRequestCount,
      requirementCount,
      recentDonations,
      recentRequests,
      recentNgos,
    ] = await Promise.all([
      Donor.countDocuments(),
      NGO.countDocuments(),
      NGO.countDocuments({ verified: true }),
      NGO.countDocuments({ verified: { $ne: true } }),
      Donation.countDocuments(),
      Donation.countDocuments({ status: "Available" }),
      Donation.countDocuments({ status: { $in: ["Accepted", "Completed"] } }),
      DonationRequest.countDocuments(),
      DonationRequest.countDocuments({ status: "Pending" }),
      FoodRequirement.countDocuments({ status: "active" }),
      Donation.find().sort({ createdAt: -1 }).limit(15).lean(),
      DonationRequest.find().sort({ createdAt: -1 }).limit(15).lean(),
      NGO.find().sort({ createdAt: -1 }).limit(15).lean(),
    ]);

    res.json({
      success: true,
      stats: {
        donors: donorCount,
        ngos: ngoCount,
        verifiedNgos: verifiedNgoCount,
        pendingNgos: pendingNgoCount,
        donations: donationCount,
        availableDonations: pendingDonationCount,
        acceptedDonations: acceptedDonationCount,
        donationRequests: requestCount,
        pendingRequests: pendingRequestCount,
        activeRequirements: requirementCount,
      },
      recentDonations,
      recentRequests,
      recentNgos,
    });
  } catch (err) {
    console.error("Admin overview error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get("/donors", async (req, res) => {
  try {
    const donors = await Donor.find().sort({ createdAt: -1 }).limit(200).lean();
    const emails = donors.map(d => d.email);
    const donations = await Donation.find({ donorEmail: { $in: emails } }).lean();
    const counts = donations.reduce((acc, d) => {
      acc[d.donorEmail] = (acc[d.donorEmail] || 0) + 1;
      return acc;
    }, {});

    res.json({
      success: true,
      donors: donors.map(d => ({
        ...d,
        password: undefined,
        donationsCount: counts[d.email] || d.donationsCount || 0,
      })),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get("/ngos", async (req, res) => {
  try {
    const { status = "all", search = "" } = req.query;
    const filter = {};
    if (status === "verified") filter.verified = true;
    if (status === "pending") filter.verified = { $ne: true };
    if (status === "rejected") filter.verificationStatus = "rejected";
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ orgName: rx }, { email: rx }, { city: rx }, { pickupAddress: rx }];
    }

    const [ngos, requirements, requests] = await Promise.all([
      NGO.find(filter).sort({ createdAt: -1 }).limit(200).lean(),
      FoodRequirement.find({ status: "active" }).lean(),
      DonationRequest.find().lean(),
    ]);

    const reqCounts = requirements.reduce((acc, r) => {
      acc[String(r.ngoId)] = (acc[String(r.ngoId)] || 0) + 1;
      return acc;
    }, {});
    const donationCounts = requests.reduce((acc, r) => {
      if (r.targetOrg?.ngoId) {
        const key = String(r.targetOrg.ngoId);
        acc[key] = acc[key] || { total: 0, accepted: 0, pending: 0, rejected: 0 };
        acc[key].total += 1;
        if (r.status === "Accepted" || r.status === "Completed") acc[key].accepted += 1;
        if (r.status === "Pending") acc[key].pending += 1;
        if (r.status === "Rejected") acc[key].rejected += 1;
      }
      return acc;
    }, {});

    const emails = ngos.map(n => n.email);
    const certificates = await Certificate.find({
      $or: [
        { email: { $in: emails } },
        { orgName: { $in: ngos.map(n => n.orgName) } },
      ],
    }).sort({ createdAt: -1 }).lean();
    const certByEmail = {};
    for (const cert of certificates) {
      const key = (cert.email || "").toLowerCase();
      if (key && !certByEmail[key]) certByEmail[key] = cert;
    }

    res.json({
      success: true,
      ngos: ngos.map(n => {
        const cert = certByEmail[(n.email || "").toLowerCase()];
        return {
          ...n,
          password: undefined,
          activeRequirements: reqCounts[String(n._id)] || 0,
          donationStats: donationCounts[String(n._id)] || { total: 0, accepted: 0, pending: 0, rejected: 0 },
          certificateStatus: cert?.status || "none",
          certificateId: cert?._id,
        };
      }),
    });
  } catch (err) {
    console.error("Admin NGOs error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

router.patch("/ngos/:id/verification", async (req, res) => {
  try {
    const { action, notes = "" } = req.body || {};
    if (!["verify", "reject"].includes(action)) {
      return res.status(400).json({ success: false, message: "action must be verify or reject." });
    }

    const ngo = await NGO.findById(req.params.id);
    if (!ngo) return res.status(404).json({ success: false, message: "NGO not found." });

    if (action === "verify") {
      const approvedCert = await Certificate.findOne({
        status: "approved",
        $or: [{ email: ngo.email }, { orgName: ngo.orgName }],
      }).lean();
      if (!approvedCert) {
        return res.status(400).json({
          success: false,
          message: "An approved registration certificate is required before verification.",
        });
      }
      ngo.verified = true;
      ngo.verificationStatus = "verified";
      ngo.certificateId = approvedCert._id;
      ngo.verifiedAt = new Date();
    } else {
      ngo.verified = false;
      ngo.verificationStatus = "rejected";
      ngo.verifiedAt = undefined;
    }

    ngo.verificationNotes = notes.toString().slice(0, 2000);
    ngo.reviewedBy = req.authUser?.email || req.authUser?.name || "Admin";
    await ngo.save();

    roleDb.upsertNgoProfile({
      ngoId: ngo._id,
      orgName: ngo.orgName,
      email: ngo.email,
      phone: ngo.phone,
      address: ngo.pickupAddress,
      city: ngo.city,
      serviceArea: ngo.city,
      lat: ngo.lat,
      lng: ngo.lng,
      verified: ngo.verified,
      verificationStatus: ngo.verificationStatus,
    }).catch(() => {});

    roleDb.recordAdminAudit({
      adminId: req.authUser?.id,
      adminEmail: req.authUser?.email,
      action: `ngo_${action}`,
      entityType: "NGO",
      entityId: ngo._id,
      details: { notes },
    }).catch(() => {});

    res.json({ success: true, ngo });
  } catch (err) {
    console.error("NGO verification error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get("/donations", async (req, res) => {
  try {
    const { status = "all", city = "all", search = "" } = req.query;
    const filter = {};
    if (status !== "all") filter.status = status;
    if (city !== "all") filter.city = new RegExp(escapeRegex(city), "i");
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [
        { donorName: rx },
        { donorEmail: rx },
        { foodName: rx },
        { pickupAddress: rx },
        { "selectedOrganization.name": rx },
        { "acceptedBy.orgName": rx },
      ];
    }
    const donations = await Donation.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    res.json({ success: true, donations });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get("/requests", async (req, res) => {
  try {
    const { status = "all" } = req.query;
    const filter = {};
    if (status !== "all") filter.status = status;
    const requests = await DonationRequest.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    res.json({ success: true, requests });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
