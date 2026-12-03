const mongoose = require("mongoose");

const donationSchema = new mongoose.Schema({
  // Donor info
  donorName:    { type: String, required: true },
  donorEmail:   { type: String, required: true, lowercase: true, trim: true },
  donorPhone:   { type: String, required: true },
  donorUserId:  { type: mongoose.Schema.Types.ObjectId, ref: "User" },

  // Food info
  foodName:     { type: String, required: true },
  foodCategory: { type: String, default: "" },
  foodItems:    {
    type: [
      {
        name: String,
        quantity: Number,
        unit: String,
      },
    ],
    default: [],
  },
  quantity:     { type: Number, required: true },
  unit:         { type: String, default: "kg" },
  foodType:     { type: String, enum: ["veg", "nonveg"], default: "veg" },
  foodCondition:{ type: String, enum: ["Fresh", "Spoiled"], default: "Fresh" },
  cookedAt:     { type: Date, required: true },

  // Location (restricted to Sriperumbudur & Kanchipuram)
  pickupAddress:{ type: String, required: true },
  location:     { type: String, required: true },
  city:         { type: String, required: true },
  landmark:     { type: String, default: "" },
  donorLat:     { type: Number },
  donorLng:     { type: Number },

  // Selected / Matched Organization (supports both DB NGOs and Google Places external orgs)
  matchedReceiver: { type: mongoose.Schema.Types.ObjectId, ref: "Receiver" },
  mlScore:      { type: Number },
  selectedOrganization: {
    source:     { type: String, enum: ["ngo", "receiver", "google_places", ""], default: "" },
    ngoId:      { type: mongoose.Schema.Types.ObjectId, ref: "NGO" },
    receiverId: { type: mongoose.Schema.Types.ObjectId, ref: "Receiver" },
    placeId:    { type: String, default: "" },
    name:       { type: String, default: "" },
    type:       { type: String, enum: ["ngo", "temple", "hospital", ""], default: "" },
    address:    { type: String, default: "" },
    city:       { type: String, default: "" },
    phone:      { type: String, default: "" },
    contact:    { type: String, default: "" },
    lat:        { type: Number },
    lng:        { type: Number },
    distanceKm: { type: Number },
    verified:   { type: Boolean, default: false },
  },

  // Locked once an organization accepts the donation
  acceptedBy: {
    requestId:  { type: mongoose.Schema.Types.ObjectId, ref: "DonationRequest" },
    orgName:    { type: String, default: "" },
    orgType:    { type: String, default: "" },
    orgEmail:   { type: String, default: "" },
    address:    { type: String, default: "" },
    phone:      { type: String, default: "" },
    contact:    { type: String, default: "" },
    ngoId:      { type: mongoose.Schema.Types.ObjectId, ref: "NGO" },
    receiverId: { type: mongoose.Schema.Types.ObjectId, ref: "Receiver" },
    placeId:    { type: String, default: "" },
    acceptedAt: { type: Date },
  },

  // Two-way workflow statuses + legacy values for backwards compatibility
  matchingRoute: {
    type: String,
    enum: ["ngo", "ngo_enquiry", "external", "available", ""],
    default: "",
  },
  rejections: {
    type: [
      {
        ngoId: { type: mongoose.Schema.Types.ObjectId, ref: "NGO" },
        orgName: String,
        orgEmail: String,
        rejectedAt: { type: Date, default: Date.now },
      },
    ],
    default: [],
  },
  status: {
    type: String,
    enum: [
      "Available",
      "Pending",
      "Accepted",
      "Rejected",
      "Completed",
      "Cancelled",
      "posted",
      "assigned",
      "accepted",
      "collected",
      "served",
      "expired",
    ],
    default: "Available",
  },

  completedAt:  { type: Date },
  cancelledAt:  { type: Date },
  createdAt:    { type: Date, default: Date.now },
  updatedAt:    { type: Date, default: Date.now },
});

donationSchema.index({ donorEmail: 1, createdAt: -1 });
donationSchema.index({ status: 1, city: 1 });

module.exports = mongoose.model("Donation", donationSchema);
