const mongoose = require("mongoose");

const foodRequirementSchema = new mongoose.Schema({
  ngoId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "NGO",
    required: true,
    index: true,
  },
  ngoEmail: { type: String, required: true, lowercase: true, trim: true },
  orgName: { type: String, required: true, trim: true },

  requiredQuantity: { type: Number, required: true, min: 0.1 },
  unit: {
    type: String,
    enum: ["kg", "Packets", "Plates", "Boxes"],
    required: true,
  },
  peopleCount: { type: Number, required: true, min: 1 },

  address: { type: String, required: true, trim: true },
  serviceArea: {
    type: String,
    enum: ["Sriperumbudur", "Kanchipuram"],
    required: true,
  },
  lat: { type: Number },
  lng: { type: Number },

  foodTypes: { type: [String], default: [] },
  dietaryPreference: {
    type: String,
    enum: ["veg", "nonveg", "both"],
    default: "both",
  },
  details: { type: String, default: "" },
  status: {
    type: String,
    enum: ["active", "inactive"],
    default: "active",
  },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

foodRequirementSchema.index({ ngoId: 1, status: 1, createdAt: -1 });
foodRequirementSchema.index({ serviceArea: 1, status: 1 });

module.exports = mongoose.model("FoodRequirement", foodRequirementSchema);
