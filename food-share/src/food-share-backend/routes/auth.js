
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const User = require("../models/User");
const Donor = require("../models/Donor");
const NGO = require("../models/NGO");
const Admin = require("../models/Admin");

const {
  validateServiceArea,
  SERVICE_CENTERS,
} = require("../utils/locationGuard");
const roleDb = require("../utils/roleDatabases");

const router = express.Router();

// ── JWT Helper ────────────────────────────────────────────────

const sign = (id) =>
  jwt.sign(
    { id },
    process.env.JWT_SECRET || "foodshare_secret_key_2024",
    { expiresIn: "7d" }
  );

// ── Admin Environment Credentials ─────────────────────────────

const getAdminCredentials = () => ({
  adminEmail: (process.env.ADMIN_EMAIL || "").toLowerCase().trim(),
  adminPassword: process.env.ADMIN_PASSWORD || "",
});

// ── Validation Helpers ────────────────────────────────────────

function validatePhoneNumber(phone) {
  if (!phone) {
    return {
      valid: false,
      message: "Phone number is required.",
    };
  }

  const cleaned = phone.toString().replace(/\D/g, "");

  const tenDigit =
    cleaned.length === 12 && cleaned.startsWith("91")
      ? cleaned.slice(2)
      : cleaned;

  if (!/^[6-9]\d{9}$/.test(tenDigit)) {
    return {
      valid: false,
      message:
        "Phone number must be a valid 10-digit mobile number (e.g. 9876543210).",
    };
  }

  return {
    valid: true,
    sanitized: tenDigit,
  };
}

function validateStrongPassword(password) {
  if (!password || password.length < 8) {
    return {
      valid: false,
      message: "Password must be at least 8 characters long.",
    };
  }

  if (!/[A-Z]/.test(password)) {
    return {
      valid: false,
      message: "Password must contain at least one uppercase letter (A-Z).",
    };
  }

  if (!/[a-z]/.test(password)) {
    return {
      valid: false,
      message: "Password must contain at least one lowercase letter (a-z).",
    };
  }

  if (!/[0-9]/.test(password)) {
    return {
      valid: false,
      message: "Password must contain at least one digit (0-9).",
    };
  }

  if (!/[!@#$%^&*(),.?":{}|<>_~-]/.test(password)) {
    return {
      valid: false,
      message:
        "Password must contain at least one special character (!@#$%^&*).",
    };
  }

  return { valid: true };
}

// ── Initialize Admin Account ──────────────────────────────────

async function ensureDefaultAdmin() {
  try {
    const { adminEmail, adminPassword } = getAdminCredentials();

    if (!adminEmail || !adminPassword) {
      console.warn(
        "Admin account not initialized. Set ADMIN_EMAIL and ADMIN_PASSWORD."
      );
      return;
    }

    let existingAdmin = await Admin.findOne({
      email: adminEmail,
    });

    if (!existingAdmin) {
      existingAdmin = await Admin.create({
        name: "Platform Administrator",
        email: adminEmail,
        password: adminPassword,
        phone: "9876543210",
        role: "admin",
      });

      console.log("Default admin account initialized.");
    }

    // Synchronize with User collection for existing references.
    const existingUser = await User.findOne({
      email: adminEmail,
    });

    if (!existingUser) {
      await User.create({
        name: "Platform Administrator",
        email: adminEmail,
        password: adminPassword,
        phone: "9876543210",
        role: "admin",
      });
    }
  } catch (err) {
    console.error("Could not initialize default admin:", err.message);
  }
}

// Initialize admin after MongoDB connects.
mongoose.connection.on("connected", () => {
  ensureDefaultAdmin();
});

// ── REGISTER ──────────────────────────────────────────────────

router.post("/register", async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      phone,
      role = "donor",
      orgName,
      city,
      pickupAddress,
      peopleCount,
      foodQuantity,
      foodType,
      urgency,
      daysActive,
      message,
    } = req.body;

    // Public admin registration is not allowed.
    if (role === "admin") {
      return res.status(403).json({
        message: "Admin registration is not allowed.",
      });
    }

    if (role !== "donor" && role !== "ngo") {
      return res.status(400).json({
        message: "Invalid registration role.",
      });
    }

    if (!email) {
      return res.status(400).json({
        message: "Email is required.",
      });
    }

    const cleanEmail = email.toString().toLowerCase().trim();

    // 1. Phone validation.
    const phoneCheck = validatePhoneNumber(phone);

    if (!phoneCheck.valid) {
      return res.status(400).json({
        message: phoneCheck.message,
      });
    }

    const cleanPhone = phoneCheck.sanitized;

    // 2. Strong password validation.
    const passCheck = validateStrongPassword(password);

    if (!passCheck.valid) {
      return res.status(400).json({
        message: passCheck.message,
      });
    }

    // 3. Check email across all collections.
    const [
      donorExists,
      ngoExists,
      adminExists,
      userExists,
    ] = await Promise.all([
      Donor.findOne({ email: cleanEmail }),
      NGO.findOne({ email: cleanEmail }),
      Admin.findOne({ email: cleanEmail }),
      User.findOne({ email: cleanEmail }),
    ]);

    if (donorExists || ngoExists || adminExists || userExists) {
      return res.status(400).json({
        message: "Email already registered. Please log in.",
      });
    }

    let createdRecord = null;
    let assignedRole = role;

    // 4. Validate service area.
    let resolvedCity = "Kanchipuram";
    let resolvedCoords = SERVICE_CENTERS.Kanchipuram;

    if (role === "ngo" || (city && city.trim())) {
      const areaCheck = validateServiceArea({
        city: city || "Kanchipuram",
        address: pickupAddress,
      });

      if (!areaCheck.valid) {
        return res.status(400).json({
          message: areaCheck.message,
        });
      }

      resolvedCity = areaCheck.city;

      resolvedCoords =
        SERVICE_CENTERS[resolvedCity] ||
        SERVICE_CENTERS.Kanchipuram;
    }

    // 5. NGO registration.
    if (role === "ngo") {
      createdRecord = await NGO.create({
        orgName: orgName || name || "NGO Partner",
        name: name || orgName || "Contact Person",
        email: cleanEmail,
        password,
        phone: cleanPhone,
        city: resolvedCity,
        pickupAddress: pickupAddress || "",
        lat: resolvedCoords.lat,
        lng: resolvedCoords.lng,
        peopleCount: parseInt(peopleCount) || 0,
        foodQuantity: parseInt(foodQuantity) || 0,
        foodType: foodType || "veg",
        urgency: urgency || "medium",
        daysActive: parseInt(daysActive) || 7,
        message: message || "",
        acceptedFoodTypes: Array.isArray(req.body.acceptedFoodTypes) ? req.body.acceptedFoodTypes : [],
        verificationStatus: "pending",
        role: "ngo",
      });

      assignedRole = "ngo";
    } else {
      // 6. Donor registration.
      createdRecord = await Donor.create({
        name: name || "Food Donor",
        email: cleanEmail,
        password,
        phone: cleanPhone,
        city: resolvedCity,
        address: pickupAddress || "",
        role: "donor",
      });

      assignedRole = "donor";
    }

    // 7. Synchronize with User collection.
    try {
      await User.create({
        name: name || orgName,
        email: cleanEmail,
        password,
        phone: cleanPhone,
        role: assignedRole,
        orgName: orgName || "",
        city: resolvedCity,
      });
    } catch (err) {
      console.error(
        "User synchronization warning:",
        err.message
      );
    }

    // Mirror profile into the role-specific database.
    if (assignedRole === "donor") {
      roleDb.upsertDonorProfile({
        donorId: createdRecord._id,
        name: createdRecord.name,
        email: cleanEmail,
        phone: cleanPhone,
        address: createdRecord.address || createdRecord.pickupAddress || "",
        city: createdRecord.city || resolvedCity,
      }).catch(err => console.warn("Donor DB mirror warning:", err.message));
    } else {
      roleDb.upsertNgoProfile({
        ngoId: createdRecord._id,
        orgName: createdRecord.orgName,
        email: cleanEmail,
        phone: cleanPhone,
        address: createdRecord.pickupAddress || "",
        city: createdRecord.city || resolvedCity,
        serviceArea: createdRecord.city || resolvedCity,
        lat: createdRecord.lat,
        lng: createdRecord.lng,
        verified: false,
        verificationStatus: "pending",
      }).catch(err => console.warn("NGO DB mirror warning:", err.message));
    }

    // 8. Generate JWT.
    const token = sign(createdRecord._id);

    return res.status(201).json({
      success: true,
      token,
      user: {
        id: createdRecord._id,
        name: createdRecord.name || createdRecord.orgName,
        email: createdRecord.email,
        phone: cleanPhone,
        role: assignedRole,
        orgName: createdRecord.orgName || "",
        city: createdRecord.city || resolvedCity,
        verified: Boolean(createdRecord.verified),
        verificationStatus: createdRecord.verificationStatus || "pending",
        pickupAddress: createdRecord.pickupAddress || "",
      },
    });
  } catch (err) {
    console.error("Registration error:", err);

    return res.status(500).json({
      message: err.message || "Registration failed",
    });
  }
});

// ── LOGIN ─────────────────────────────────────────────────────

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required.",
      });
    }

    const cleanEmail = email.toString().toLowerCase().trim();

    const { adminEmail, adminPassword } =
      getAdminCredentials();

    // 1. Admin login using environment credentials.
    if (
      adminEmail &&
      adminPassword &&
      cleanEmail === adminEmail &&
      password === adminPassword
    ) {
      let adminUser = await Admin.findOne({
        email: adminEmail,
      });

      if (!adminUser) {
        adminUser = await Admin.create({
          name: "Platform Administrator",
          email: adminEmail,
          password: adminPassword,
          phone: "9876543210",
          role: "admin",
        });
      }

      // Ensure User collection has the admin record.
      const existingUser = await User.findOne({
        email: adminEmail,
      });

      if (!existingUser) {
        await User.create({
          name: "Platform Administrator",
          email: adminEmail,
          password: adminPassword,
          phone: "9876543210",
          role: "admin",
        });
      }

      return res.json({
        success: true,
        token: sign(adminUser._id),
        user: {
          id: adminUser._id,
          name: adminUser.name,
          email: adminUser.email,
          phone: adminUser.phone,
          role: "admin",
        },
      });
    }

    // 2. Check Admin collection.
    const adminUser = await Admin.findOne({
      email: cleanEmail,
    });

    if (
      adminUser &&
      (await adminUser.matchPassword(password))
    ) {
      return res.json({
        success: true,
        token: sign(adminUser._id),
        user: {
          id: adminUser._id,
          name: adminUser.name,
          email: adminUser.email,
          phone: adminUser.phone,
          role: "admin",
        },
      });
    }

    // 3. Check NGO collection.
    const ngoUser = await NGO.findOne({
      email: cleanEmail,
    });

    if (
      ngoUser &&
      (await ngoUser.matchPassword(password))
    ) {
      return res.json({
        success: true,
        token: sign(ngoUser._id),
        user: {
          id: ngoUser._id,
          name: ngoUser.name || ngoUser.orgName,
          email: ngoUser.email,
          phone: ngoUser.phone,
          role: "ngo",
          orgName: ngoUser.orgName,
          city: ngoUser.city,
          verified: Boolean(ngoUser.verified),
          verificationStatus: ngoUser.verificationStatus || (ngoUser.verified ? "verified" : "pending"),
          pickupAddress: ngoUser.pickupAddress || "",
          peopleCount: ngoUser.peopleCount || 0,
        },
      });
    }

    // 4. Check Donor collection.
    const donorUser = await Donor.findOne({
      email: cleanEmail,
    });

    if (
      donorUser &&
      (await donorUser.matchPassword(password))
    ) {
      return res.json({
        success: true,
        token: sign(donorUser._id),
        user: {
          id: donorUser._id,
          name: donorUser.name,
          email: donorUser.email,
          phone: donorUser.phone,
          role: "donor",
          city: donorUser.city,
        },
      });
    }

    // 5. Fallback to general User collection.
    const generalUser = await User.findOne({
      email: cleanEmail,
    });

    if (
      generalUser &&
      (await generalUser.matchPassword(password))
    ) {
      return res.json({
        success: true,
        token: sign(generalUser._id),
        user: {
          id: generalUser._id,
          name: generalUser.name,
          email: generalUser.email,
          phone: generalUser.phone,
          role: generalUser.role || "donor",
          orgName: generalUser.orgName,
          city: generalUser.city,
        },
      });
    }

    return res.status(401).json({
      message: "Invalid email or password.",
    });
  } catch (err) {
    console.error("Login error:", err);

    return res.status(500).json({
      message: err.message || "Login failed",
    });
  }
});

module.exports = router;
