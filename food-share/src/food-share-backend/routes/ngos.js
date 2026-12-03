const express = require("express");
const NGO = require("../models/NGO");
const Donor = require("../models/Donor");
const Donation = require("../models/Donation");
const DonationRequest = require("../models/DonationRequest");
const FoodRequirement = require("../models/FoodRequirement");
const Certificate = require("../models/Certificate");
const { requireRoles } = require("../middleware/authMiddleware");
const { validateServiceArea, SERVICE_CENTERS } = require("../utils/locationGuard");
const roleDb = require("../utils/roleDatabases");

const router = express.Router();
router.use(requireRoles("ngo", "admin"));

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function resolveNgo(req) {
  const auth = req.authUser || {};
  const email = (auth.email || "").toLowerCase().trim();
  const orgName = auth.orgName || auth.name || "";

  let ngo = null;
  if (auth.id && /^[a-f\d]{24}$/i.test(String(auth.id))) {
    ngo = await NGO.findById(auth.id).lean().catch(() => null);
  }
  if (!ngo && email) ngo = await NGO.findOne({ email }).lean();
  if (!ngo && orgName) {
    ngo = await NGO.findOne({ orgName: { $regex: new RegExp(`^${escapeRegex(orgName)}$`, "i") } }).lean();
  }
  return ngo;
}

router.get("/me", async (req, res) => {
  try {
    const ngo = await resolveNgo(req);
    if (!ngo) return res.status(404).json({ success: false, message: "NGO profile not found." });

    const [requirements, requests, donations, certificate] = await Promise.all([
      FoodRequirement.find({ ngoId: ngo._id }).sort({ createdAt: -1 }).limit(10).lean(),
      DonationRequest.find({ "targetOrg.ngoId": ngo._id }).sort({ createdAt: -1 }).limit(100).lean(),
      Donation.find({ "acceptedBy.ngoId": ngo._id }).sort({ createdAt: -1 }).limit(100).lean(),
      Certificate.findOne({
        $or: [
          { email: ngo.email },
          { orgName: ngo.orgName },
        ],
      }).sort({ createdAt: -1 }).lean(),
    ]);

    const received = donations.filter(d => ["Accepted", "Completed"].includes(d.status));
    const stats = {
      receivedCount: received.length,
      completedCount: donations.filter(d => d.status === "Completed").length,
      pendingRequests: requests.filter(r => r.status === "Pending").length,
      acceptedRequests: requests.filter(r => r.status === "Accepted").length,
      rejectedRequests: requests.filter(r => r.status === "Rejected").length,
      quantityByUnit: received.reduce((acc, d) => {
        const key = (d.unit || "kg").toString().toLowerCase();
        if (["kg", "packets", "plates", "boxes"].includes(key)) {
          acc[key] = (acc[key] || 0) + (Number(d.quantity) || 0);
        }
        return acc;
      }, { kg: 0, packets: 0, plates: 0, boxes: 0 }),
    };

    res.json({
      success: true,
      ngo: {
        ...ngo,
        password: undefined,
        certificateStatus: certificate?.status || "none",
        certificate: certificate
          ? {
              id: certificate._id,
              status: certificate.status,
              fileName: certificate.fileName,
              fileUrl: certificate.fileUrl,
              reviewedAt: certificate.reviewedAt,
              adminNotes: certificate.adminNotes,
            }
          : null,
      },
      requirements,
      stats,
      recentRequests: requests.slice(0, 20),
      recentDonations: donations.slice(0, 20),
    });
  } catch (err) {
    console.error("NGO profile error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

router.patch("/me", async (req, res) => {
  try {
    const ngo = await resolveNgo(req);
    if (!ngo) return res.status(404).json({ success: false, message: "NGO profile not found." });

    const { phone, pickupAddress, city, address, lat, lng, acceptedFoodTypes } = req.body || {};
    const update = {};

    if (phone !== undefined) update.phone = phone.toString().trim();
    if (pickupAddress !== undefined || address !== undefined) {
      update.pickupAddress = (pickupAddress || address || "").toString().trim();
    }
    if (city !== undefined || req.body?.serviceArea !== undefined) {
      const areaCheck = validateServiceArea({
        city: city || req.body.serviceArea,
        address: update.pickupAddress || ngo.pickupAddress,
        lat,
        lng,
      });
      if (!areaCheck.valid) return res.status(400).json({ success: false, message: areaCheck.message });
      update.city = areaCheck.city;
      update.lat = lat !== undefined ? Number(lat) : areaCheck.lat;
      update.lng = lng !== undefined ? Number(lng) : areaCheck.lng;
    }
    if (Array.isArray(acceptedFoodTypes)) {
      update.acceptedFoodTypes = acceptedFoodTypes.map(f => String(f).trim()).filter(Boolean);
    }

    const updated = await NGO.findByIdAndUpdate(ngo._id, { $set: update }, { new: true }).lean();
    roleDb.upsertNgoProfile({
      ngoId: updated._id,
      orgName: updated.orgName,
      email: updated.email,
      phone: updated.phone,
      address: updated.pickupAddress,
      city: updated.city,
      serviceArea: updated.city,
      lat: updated.lat,
      lng: updated.lng,
      verified: updated.verified,
      verificationStatus: updated.verificationStatus,
    }).catch(() => {});

    res.json({ success: true, ngo: updated });
  } catch (err) {
    console.error("Update NGO profile error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
