const QUANTITY_UNITS = ["kg", "Packets", "Plates", "Boxes"];

const QUANTITY_THRESHOLDS = {
  kg: 20,
  packets: 100,
  plates: 100,
  boxes: 100,
};

const FOOD_CATEGORIES = [
  "Rice",
  "Vegetables",
  "Cooked Meals",
  "Fruits",
  "Packaged Food",
  "Other",
];

function normalizeQuantityUnit(unit) {
  const raw = (unit || "").toString().trim().toLowerCase();
  if (raw === "kg") return "kg";
  if (raw === "packet" || raw === "packets") return "Packets";
  if (raw === "plate" || raw === "plates") return "Plates";
  if (raw === "box" || raw === "boxes") return "Boxes";
  return null;
}

function unitKey(unit) {
  return normalizeQuantityUnit(unit)?.toLowerCase() || "";
}

function meetsNgoQuantityThreshold(quantity, unit) {
  const normalizedUnit = normalizeQuantityUnit(unit);
  if (!normalizedUnit) return false;
  const qty = Number(quantity);
  if (!Number.isFinite(qty)) return false;
  return qty > QUANTITY_THRESHOLDS[unitKey(unit)];
}

function foodTypeCompatible(donation, ngo = {}, requirement = null) {
  const dietary = (requirement?.dietaryPreference || ngo.foodType || "both").toLowerCase();
  const donationType = (donation.foodType || "veg").toLowerCase();

  if (donationType === "nonveg" && dietary === "veg") return false;
  if (dietary === "nonveg" && donationType === "veg") return false;

  const acceptedCategories = Array.isArray(requirement?.foodTypes)
    ? requirement.foodTypes.filter(Boolean)
    : [];

  if (acceptedCategories.length > 0) {
    const donationCategory = (donation.foodName || donation.foodCategory || "")
      .toString()
      .trim()
      .toLowerCase();
    const accepted = acceptedCategories.some(
      category => category.toString().trim().toLowerCase() === donationCategory
    );
    if (!accepted) return false;
  }

  return true;
}

function requirementQuantityMatches(donationQuantity, donationUnit, requirement) {
  if (!requirement) return true;
  if (unitKey(requirement.unit) !== unitKey(donationUnit)) return false;
  const required = Number(requirement.requiredQuantity);
  const available = Number(donationQuantity);
  if (!Number.isFinite(required) || !Number.isFinite(available)) return false;
  return required <= available;
}

module.exports = {
  FOOD_CATEGORIES,
  QUANTITY_UNITS,
  QUANTITY_THRESHOLDS,
  normalizeQuantityUnit,
  unitKey,
  meetsNgoQuantityThreshold,
  foodTypeCompatible,
  requirementQuantityMatches,
};
