const mongoose = require("mongoose");

const donationRequestSchema = new mongoose.Schema({
  donation: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Donation",
    required: true,
  },
  donorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  donorName:   { type: String, required: true },
  donorEmail:  { type: String, required: true, lowercase: true, trim: true },
  donorPhone:  { type: String, required: true },

  // Target organization (registered NGO, DB Receiver, or external Google Places org)
  targetOrg: {
    source:     { type: String, enum: ["ngo", "receiver", "google_places"], required: true },
    ngoId:      { type: mongoose.Schema.Types.ObjectId, ref: "NGO" },
    receiverId: { type: mongoose.Schema.Types.ObjectId, ref: "Receiver" },
    placeId:    { type: String, default: "" },
    orgName:    { type: String, required: true },
    orgType:    { type: String, enum: ["ngo", "temple", "hospital"], required: true },
    orgEmail:   { type: String, default: "", lowercase: true, trim: true },
    address:    { type: String, default: "" },
    city:       { type: String, default: "" },
    phone:      { type: String, default: "" },
    lat:        { type: Number },
    lng:        { type: Number },
    verified:   { type: Boolean, default: false },
  },

  // Snapshot of donation details for fast rendering
  foodName:      { type: String, required: true },
  foodCategory:  { type: String, default: "" },
  quantity:      { type: Number, required: true },
  unit:          { type: String, default: "kg" },
  foodType:      { type: String, default: "veg" },
  pickupAddress: { type: String, required: true },
  city:          { type: String, required: true },
  donorLat:      { type: Number },
  donorLng:      { type: Number },
  distanceKm:    { type: Number, default: 0 },

  requestType: {
    type: String,
    enum: ["suggestion", "need_check", "available_claim"],
    default: "suggestion",
  },
  message: { type: String, default: "" },

  status: {
    type: String,
    enum: ["Pending", "Accepted", "Rejected", "Completed", "Cancelled"],
    default: "Pending",
  },
  responseNote: { type: String, default: "" },
  respondedBy:  { type: String, default: "" },
  respondedAt:  { type: Date },
  completedAt:  { type: Date },
  createdAt:    { type: Date, default: Date.now },
});

donationRequestSchema.index({ donation: 1, status: 1 });
donationRequestSchema.index({ donorEmail: 1, createdAt: -1 });
donationRequestSchema.index({ "targetOrg.ngoId": 1, status: 1 });
donationRequestSchema.index({ "targetOrg.orgName": 1, status: 1 });

module.exports = mongoose.model("DonationRequest", donationRequestSchema);
