
const mongoose = require("mongoose");

const certificateSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },

  orgName: {
    type: String,
    required: true,
    trim: true,
  },

  email: {
    type: String,
    default: "",
  },

  phone: {
    type: String,
    default: "",
  },

  city: {
    type: String,
    default: "",
  },

  certType: {
    type: String,
    required: true,
    // Examples: 12a, 80g, niti, trust, fssai, other
  },

  // Original uploaded certificate filename
  fileName: {
    type: String,
    required: true,
  },

  // MongoDB GridFS file reference
  // Stores the ObjectId of the actual uploaded file in GridFS.
  gridFsFileId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null,
  },

  // Retained for compatibility with older certificate records.
  // New uploads will use gridFsFileId.
  filePath: {
    type: String,
    default: "",
  },

  fileUrl: {
    type: String,
    default: "",
  },

  mimeType: {
    type: String,
    required: true,
  },

  fileSize: {
    type: Number,
    default: 0,
  },

  // -----------------------------------------
  // GEMINI AI ANALYSIS RESULTS
  // -----------------------------------------
  aiAnalysis: {
    verified: {
      type: Boolean,
      default: false,
    },

    confidence: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    orgNameMatch: {
      type: Boolean,
      default: false,
    },

    extractedOrgName: {
      type: String,
      default: "",
    },

    registrationNumber: {
      type: String,
      default: "",
    },

    dateOfIssue: {
      type: String,
      default: "",
    },

    validUntil: {
      type: String,
      default: "",
    },

    address: {
      type: String,
      default: "",
    },

    issuingAuthority: {
      type: String,
      default: "",
    },

    detectedCertType: {
      type: String,
      default: "",
    },

    missingFields: {
      type: [String],
      default: [],
    },

    unreadableContent: {
      type: [String],
      default: [],
    },

    inconsistencies: {
      type: [String],
      default: [],
    },

    flags: {
      type: [String],
      default: [],
    },

    summary: {
      type: String,
      default: "",
    },

    recommendation: {
      type: String,
      default: "",
    },

    disclaimer: {
      type: String,
      default:
        "Notice: AI analysis is an automated assessment to assist verification and does not guarantee certificate authenticity or legal validity.",
    },
  },

  // -----------------------------------------
  // ADMIN REVIEW WORKFLOW
  // -----------------------------------------
  status: {
    type: String,
    enum: ["pending", "approved", "rejected", "reupload"],
    default: "pending",
  },

  adminNotes: {
    type: String,
    default: "",
  },

  reviewedAt: {
    type: Date,
    default: null,
  },

  reviewedBy: {
    type: String,
    default: "Admin",
  },

  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// -----------------------------------------
// DATABASE INDEXES
// -----------------------------------------
certificateSchema.index({ status: 1, createdAt: -1 });
certificateSchema.index({ orgName: 1 });
certificateSchema.index({ gridFsFileId: 1 });

module.exports = mongoose.model("Certificate", certificateSchema);
