const express = require("express");
const FoodRequirement = require("../models/FoodRequirement");
const NGO = require("../models/NGO");
const { requireRoles } = require("../middleware/authMiddleware");
const { validateServiceArea } = require("../utils/locationGuard");
const { normalizeQuantityUnit, QUANTITY_UNITS, FOOD_CATEGORIES } = require("../utils/foodRules");
const roleDb = require("../utils/roleDatabases");

const router = express.Router();
router.use(requireRoles("ngo", "admin"));

async function resolveNgo(req) {
  const auth = req.authUser || {};
  const email = (auth.email || req.body?.ngoEmail || req.query?.ngoEmail || "").toLowerCase().trim();
  const orgName = auth.orgName || auth.name || req.body?.orgName || req.query?.orgName || "";

  let ngo = null;
  if (auth.id && /^[a-f\d]{24}$/i.test(String(auth.id))) {
    ngo = await NGO.findById(auth.id).lean().catch(() => null);
  }
  if (!ngo && email) ngo = await NGO.findOne({ email }).lean();
  if (!ngo && orgName) {
    ngo = await NGO.findOne({ orgName: { $regex: new RegExp(orgName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") } }).lean();
  }
  return ngo;
}

router.get("/mine", async (req, res) => {
  try {
    const ngo = await resolveNgo(req);
    if (!ngo) return res.status(404).json({ success: false, message: "NGO profile not found." });
    const requirements = await FoodRequirement.find({ ngoId: ngo._id }).sort({ createdAt: -1 }).lean();
    res.json({ success: true, requirements });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post("/", async (req, res) => {
  try {
    const ngo = await resolveNgo(req);
    if (!ngo) return res.status(404).json({ success: false, message: "NGO profile not found." });

    const {
      requiredQuantity,
      unit,
      peopleCount,
      address,
      pickupAddress,
      serviceArea,
      city,
      foodTypes = [],
      dietaryPreference = "both",
      details = "",
      lat,
      lng,
    } = req.body || {};
    const resolvedAddress = address || pickupAddress || ngo.pickupAddress || "";
    const resolvedServiceArea = serviceArea || city || ngo.city;

    const normalizedUnit = normalizeQuantityUnit(unit);
    if (!normalizedUnit || !QUANTITY_UNITS.includes(normalizedUnit)) {
      return res.status(400).json({ success: false, message: "Quantity unit must be kg, Packets, Plates, or Boxes." });
    }

    const qty = Number(requiredQuantity);
    const people = Number(peopleCount);
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ success: false, message: "Required food quantity must be greater than zero." });
    }
    if (!Number.isInteger(people) || people <= 0) {
      return res.status(400).json({ success: false, message: "Number of people in need must be a positive whole number." });
    }
    if (!resolvedAddress || !resolvedAddress.toString().trim()) {
      return res.status(400).json({ success: false, message: "NGO address is required." });
    }

    const areaCheck = validateServiceArea({
      city: resolvedServiceArea || ngo.city,
      address: resolvedAddress,
      lat,
      lng,
    });
    if (!areaCheck.valid) {
      return res.status(400).json({ success: false, message: areaCheck.message });
    }

    const cleanedFoodTypes = Array.isArray(foodTypes)
      ? foodTypes.map(f => String(f).trim()).filter(Boolean)
      : String(foodTypes || "").split(",").map(f => f.trim()).filter(Boolean);

    const requirement = await FoodRequirement.create({
      ngoId: ngo._id,
      ngoEmail: ngo.email,
      orgName: ngo.orgName,
      requiredQuantity: qty,
      unit: normalizedUnit,
      peopleCount: people,
      address: resolvedAddress.toString().trim(),
      serviceArea: areaCheck.city,
      lat: lat !== undefined ? Number(lat) : areaCheck.lat,
      lng: lng !== undefined ? Number(lng) : areaCheck.lng,
      foodTypes: cleanedFoodTypes,
      dietaryPreference: ["veg", "nonveg", "both"].includes(dietaryPreference) ? dietaryPreference : "both",
      details: details.toString().slice(0, 2000),
      status: "active",
    });

    roleDb.recordNgoRequirement(requirement).catch(err => {
      console.warn("Could not mirror NGO requirement:", err.message);
    });

    res.status(201).json({ success: true, requirement });
  } catch (err) {
    console.error("Create food requirement error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

router.patch("/:id/status", async (req, res) => {
  try {
    const ngo = await resolveNgo(req);
    if (!ngo) return res.status(404).json({ success: false, message: "NGO profile not found." });
    const status = req.body?.status === "inactive" ? "inactive" : "active";
    const requirement = await FoodRequirement.findOneAndUpdate(
      { _id: req.params.id, ngoId: ngo._id },
      { $set: { status, updatedAt: new Date() } },
      { new: true }
    );
    if (!requirement) return res.status(404).json({ success: false, message: "Requirement not found." });
    roleDb.recordNgoRequirement(requirement).catch(() => {});
    res.json({ success: true, requirement });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
module.exports.QUANTITY_UNITS = QUANTITY_UNITS;
module.exports.FOOD_CATEGORIES = FOOD_CATEGORIES;
