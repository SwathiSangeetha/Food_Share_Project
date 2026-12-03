const NGO = require("../models/NGO");
const FoodRequirement = require("../models/FoodRequirement");
const {
  buildCityRegex,
  haversineKm,
  SERVICE_CENTERS,
} = require("./locationGuard");
const {
  meetsNgoQuantityThreshold,
  foodTypeCompatible,
  requirementQuantityMatches,
  normalizeQuantityUnit,
} = require("./foodRules");

const MAX_NGO_DISTANCE_KM = 30;

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function latestRequirementsForNgos(ngoIds) {
  if (!ngoIds.length) return new Map();
  const requirements = await FoodRequirement.find({
    ngoId: { $in: ngoIds },
    status: "active",
  })
    .sort({ createdAt: -1 })
    .lean();

  const map = new Map();
  for (const req of requirements) {
    const key = String(req.ngoId);
    if (!map.has(key)) map.set(key, req);
  }
  return map;
}

async function evaluateNgos({
  donorLat,
  donorLng,
  quantity,
  unit,
  foodName,
  foodType = "veg",
  city,
  ngoQuery = {},
}) {
  const normalizedUnit = normalizeQuantityUnit(unit);
  const cityRegex = buildCityRegex(city);
  const ngos = await NGO.find({
    verified: true,
    city: cityRegex,
    ...ngoQuery,
  }).lean();

  const requirements = await latestRequirementsForNgos(ngos.map(n => n._id));
  const donation = { foodName, foodType };
  const results = [];

  for (const ngo of ngos) {
    const lat = Number(ngo.lat) || SERVICE_CENTERS[ngo.city]?.lat || SERVICE_CENTERS.Kanchipuram.lat;
    const lng = Number(ngo.lng) || SERVICE_CENTERS[ngo.city]?.lng || SERVICE_CENTERS.Kanchipuram.lng;
    const distanceKm = haversineKm(Number(donorLat), Number(donorLng), lat, lng);
    const requirement = requirements.get(String(ngo._id)) || null;

    const thresholdMet = meetsNgoQuantityThreshold(quantity, normalizedUnit);
    const quantityMatches = requirementQuantityMatches(quantity, normalizedUnit, requirement);
    const foodCompatible = foodTypeCompatible(donation, ngo, requirement);
    const nearby = distanceKm <= MAX_NGO_DISTANCE_KM;
    const eligible = Boolean(thresholdMet && quantityMatches && foodCompatible && nearby);

    results.push({
      ...ngo,
      id: String(ngo._id),
      ngoId: String(ngo._id),
      source: "ngo",
      isExternal: false,
      verified: true,
      type: "ngo",
      name: ngo.orgName,
      address: ngo.pickupAddress || `${ngo.city}, Tamil Nadu`,
      city: ngo.city,
      phone: ngo.phone || "",
      contact: ngo.name || ngo.orgName,
      orgEmail: ngo.email,
      lat,
      lng,
      distanceKm,
      eligible,
      matchReasons: {
        thresholdMet,
        quantityMatches,
        foodCompatible,
        nearby,
      },
      requiredQuantity: requirement?.requiredQuantity,
      requiredUnit: requirement?.unit,
      peopleCount: requirement?.peopleCount || ngo.peopleCount || 0,
      requirementDetails: requirement?.details || "",
    });
  }

  return results.sort((a, b) => a.distanceKm - b.distanceKm);
}

async function findSuitableNgos(params) {
  const evaluated = await evaluateNgos(params);
  return {
    suitable: evaluated.filter(n => n.eligible),
    nearby: evaluated.filter(n => !n.eligible && n.matchReasons.nearby),
    all: evaluated,
  };
}

async function findNgoByIdentifier({ ngoId, orgName, email }) {
  const filters = [];
  if (ngoId && /^[a-f\d]{24}$/i.test(String(ngoId))) {
    filters.push({ _id: ngoId });
  }
  if (orgName) {
    filters.push({ orgName: { $regex: new RegExp(`^${escapeRegex(orgName)}$`, "i") } });
  }
  if (email) {
    filters.push({ email: email.toString().toLowerCase().trim() });
  }
  if (!filters.length) return null;
  return NGO.findOne(filters.length === 1 ? filters[0] : { $or: filters }).lean();
}

module.exports = {
  MAX_NGO_DISTANCE_KM,
  evaluateNgos,
  findSuitableNgos,
  findNgoByIdentifier,
};
