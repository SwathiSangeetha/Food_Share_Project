const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema({
  recipientEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
  recipientRole:  { type: String, enum: ["donor", "ngo", "admin"], default: "donor" },
  title:          { type: String, required: true },
  message:        { type: String, required: true },
  type:           { type: String, enum: ["request", "accepted", "rejected", "completed", "cancelled", "info"], default: "info" },
  relatedDonationId: { type: mongoose.Schema.Types.ObjectId, ref: "Donation" },
  relatedRequestId:  { type: mongoose.Schema.Types.ObjectId, ref: "DonationRequest" },
  read:           { type: Boolean, default: false },
  createdAt:      { type: Date, default: Date.now },
});

module.exports = mongoose.model("Notification", notificationSchema);
