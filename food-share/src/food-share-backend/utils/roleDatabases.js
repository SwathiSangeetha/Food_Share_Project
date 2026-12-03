const mongoose = require("mongoose");

const DB_NAMES = {
  donor: "FoodShare_Donor",
  ngo: "FoodShare_NGO",
  admin: "FoodShare_Admin",
};

const databases = {};
const models = {};

function getDatabase(name) {
  if (!databases[name]) {
    databases[name] = mongoose.connection.useDb(name, { useCache: true });
  }
  return databases[name];
}

function defineModels() {
  if (models.donorProfile) return models;

  const donorDb = getDatabase(DB_NAMES.donor);
  const ngoDb = getDatabase(DB_NAMES.ngo);
  const adminDb = getDatabase(DB_NAMES.admin);

  const donorProfileSchema = new mongoose.Schema({
    donorId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    phone: { type: String, default: "" },
    address: { type: String, default: "" },
    city: { type: String, default: "" },
    active: { type: Boolean, default: true },
  }, { timestamps: true });

  const donorDonationSchema = new mongoose.Schema({
    donorId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    donationId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    donorName: String,
    donorEmail: { type: String, lowercase: true, index: true },
    donorPhone: String,
    foodName: String,
    foodCategory: String,
    foodType: String,
    foodCondition: String,
    quantity: Number,
    unit: String,
    preparedAt: Date,
    pickupAddress: String,
    serviceArea: String,
    donorLat: Number,
    donorLng: Number,
    matchingRoute: String,
    status: String,
    acceptedBy: {
      orgName: String,
      orgEmail: String,
      address: String,
      phone: String,
      acceptedAt: Date,
    },
  }, { timestamps: true });

  const ngoProfileSchema = new mongoose.Schema({
    ngoId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    orgName: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    phone: { type: String, default: "" },
    address: { type: String, default: "" },
    city: { type: String, default: "" },
    serviceArea: { type: String, default: "" },
    lat: Number,
    lng: Number,
    verified: { type: Boolean, default: false },
    verificationStatus: { type: String, default: "pending" },
    stats: {
      receivedCount: { type: Number, default: 0 },
      completedCount: { type: Number, default: 0 },
      rejectedCount: { type: Number, default: 0 },
      pendingCount: { type: Number, default: 0 },
      quantityByUnit: {
        kg: { type: Number, default: 0 },
        packets: { type: Number, default: 0 },
        plates: { type: Number, default: 0 },
        boxes: { type: Number, default: 0 },
      },
    },
  }, { timestamps: true });

  const ngoDonationSchema = new mongoose.Schema({
    ngoId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    orgName: String,
    donationId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    requestId: { type: mongoose.Schema.Types.ObjectId },
    foodName: String,
    foodCategory: String,
    foodType: String,
    foodCondition: String,
    quantity: Number,
    unit: String,
    preparedAt: Date,
    pickupAddress: String,
    serviceArea: String,
    donorName: String,
    donorEmail: { type: String, lowercase: true },
    donorPhone: String,
    distanceKm: Number,
    status: { type: String, enum: ["Pending", "Accepted", "Rejected", "Completed", "Cancelled", "Available"], default: "Pending" },
    responseNote: { type: String, default: "" },
    respondedAt: Date,
  }, { timestamps: true });

  const ngoRequirementSchema = new mongoose.Schema({
    requirementId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    ngoId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    orgName: String,
    requiredQuantity: Number,
    unit: String,
    peopleCount: Number,
    address: String,
    serviceArea: String,
    lat: Number,
    lng: Number,
    foodTypes: [String],
    dietaryPreference: String,
    details: String,
    status: String,
  }, { timestamps: true });

  const adminAuditSchema = new mongoose.Schema({
    adminId: { type: mongoose.Schema.Types.ObjectId },
    adminEmail: { type: String, lowercase: true },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: mongoose.Schema.Types.ObjectId,
    details: mongoose.Schema.Types.Mixed,
  }, { timestamps: true });

  models.DonorProfile = donorDb.model("DonorProfile", donorProfileSchema);
  models.DonorDonation = donorDb.model("DonorDonation", donorDonationSchema);
  models.NgoProfile = ngoDb.model("NgoProfile", ngoProfileSchema);
  models.NgoDonation = ngoDb.model("NgoDonation", ngoDonationSchema);
  models.NgoRequirementRecord = ngoDb.model("NgoRequirementRecord", ngoRequirementSchema);
  models.AdminAudit = adminDb.model("AdminAudit", adminAuditSchema);

  return models;
}

function unitStatsKey(unit) {
  const key = (unit || "").toString().trim().toLowerCase();
  return ["kg", "packets", "plates", "boxes"].includes(key) ? key : null;
}

async function upsertDonorProfile({ donorId, name, email, phone, address, city }) {
  if (!donorId || !email) return null;
  const m = defineModels();
  return m.DonorProfile.findOneAndUpdate(
    { email: email.toLowerCase().trim() },
    {
      $set: {
        donorId,
        name,
        email: email.toLowerCase().trim(),
        phone,
        address,
        city,
        active: true,
      },
      $setOnInsert: { donorId },
    },
    { upsert: true, new: true }
  );
}

async function recordDonorDonation(donation) {
  if (!donation?._id) return null;
  const m = defineModels();
  return m.DonorDonation.findOneAndUpdate(
    { donationId: donation._id },
    {
      $set: {
        donorId: donation.donorUserId,
        donorName: donation.donorName,
        donorEmail: donation.donorEmail,
        donorPhone: donation.donorPhone,
        foodName: donation.foodName,
        foodCategory: donation.foodCategory || donation.foodName,
        foodType: donation.foodType,
        foodCondition: donation.foodCondition,
        quantity: donation.quantity,
        unit: donation.unit,
        preparedAt: donation.cookedAt,
        pickupAddress: donation.pickupAddress,
        serviceArea: donation.city,
        donorLat: donation.donorLat,
        donorLng: donation.donorLng,
        matchingRoute: donation.matchingRoute,
        status: donation.status,
        acceptedBy: donation.acceptedBy
          ? {
              orgName: donation.acceptedBy.orgName,
              orgEmail: donation.acceptedBy.orgEmail,
              address: donation.acceptedBy.address,
              phone: donation.acceptedBy.phone,
              acceptedAt: donation.acceptedBy.acceptedAt,
            }
          : undefined,
      },
    },
    { upsert: true, new: true }
  );
}

async function upsertNgoProfile({ ngoId, orgName, email, phone, address, city, serviceArea, lat, lng, verified, verificationStatus }) {
  if (!ngoId || !email) return null;
  const m = defineModels();
  return m.NgoProfile.findOneAndUpdate(
    { email: email.toLowerCase().trim() },
    {
      $set: {
        ngoId,
        orgName,
        email: email.toLowerCase().trim(),
        phone,
        address,
        city,
        serviceArea,
        lat,
        lng,
        verified: Boolean(verified),
        verificationStatus: verificationStatus || (verified ? "verified" : "pending"),
      },
      $setOnInsert: { ngoId },
    },
    { upsert: true, new: true }
  );
}

async function recordNgoDonation({ ngoId, orgName, donation, requestId, status, responseNote, distanceKm }) {
  if (!ngoId || !donation?._id) return null;
  const m = defineModels();
  const filter = {
    ngoId,
    donationId: donation._id,
    requestId: requestId || undefined,
  };
  return m.NgoDonation.findOneAndUpdate(
    filter,
    {
      $set: {
        orgName,
        foodName: donation.foodName,
        foodCategory: donation.foodCategory || donation.foodName,
        foodType: donation.foodType,
        foodCondition: donation.foodCondition,
        quantity: donation.quantity,
        unit: donation.unit,
        preparedAt: donation.cookedAt,
        pickupAddress: donation.pickupAddress,
        serviceArea: donation.city,
        donorName: donation.donorName,
        donorEmail: donation.donorEmail,
        donorPhone: donation.donorPhone,
        distanceKm,
        status,
        responseNote,
        respondedAt: ["Accepted", "Rejected", "Completed", "Cancelled"].includes(status) ? new Date() : undefined,
      },
    },
    { upsert: true, new: true }
  );
}

async function updateNgoStats({ ngoId, email, orgName, status, unit, quantity }) {
  const m = defineModels();
  const update = { $set: { ngoId } };
  if (email) update.$set.email = email.toLowerCase().trim();
  if (orgName) update.$set.orgName = orgName;

  if (status === "Accepted" || status === "Completed") {
    update.$inc = { "stats.receivedCount": 1 };
    const key = unitStatsKey(unit);
    if (key && Number.isFinite(Number(quantity))) {
      update.$inc[`stats.quantityByUnit.${key}`] = Number(quantity);
    }
    if (status === "Completed") update.$inc["stats.completedCount"] = 1;
  } else if (status === "Pending") {
    update.$inc = { "stats.pendingCount": 1 };
  } else if (status === "Rejected" || status === "Cancelled") {
    update.$inc = { "stats.rejectedCount": 1 };
    update.$inc = { ...(update.$inc || {}), "stats.pendingCount": -1 };
  }

  const filter = ngoId ? { ngoId } : { email: email?.toLowerCase().trim() };
  return m.NgoProfile.findOneAndUpdate(filter, update, { upsert: Boolean(ngoId || email), new: true });
}

async function recordNgoRequirement(requirement) {
  if (!requirement?._id) return null;
  const m = defineModels();
  return m.NgoRequirementRecord.findOneAndUpdate(
    { requirementId: requirement._id },
    {
      $set: {
        ngoId: requirement.ngoId,
        orgName: requirement.orgName,
        requiredQuantity: requirement.requiredQuantity,
        unit: requirement.unit,
        peopleCount: requirement.peopleCount,
        address: requirement.address,
        serviceArea: requirement.serviceArea,
        lat: requirement.lat,
        lng: requirement.lng,
        foodTypes: requirement.foodTypes || [],
        dietaryPreference: requirement.dietaryPreference,
        details: requirement.details,
        status: requirement.status,
      },
    },
    { upsert: true, new: true }
  );
}

async function recordAdminAudit({ adminId, adminEmail, action, entityType, entityId, details }) {
  const m = defineModels();
  return m.AdminAudit.create({ adminId, adminEmail, action, entityType, entityId, details });
}

module.exports = {
  DB_NAMES,
  defineModels,
  upsertDonorProfile,
  recordDonorDonation,
  upsertNgoProfile,
  recordNgoDonation,
  updateNgoStats,
  recordNgoRequirement,
  recordAdminAudit,
};
