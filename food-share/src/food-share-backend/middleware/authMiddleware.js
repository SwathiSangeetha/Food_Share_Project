const jwt   = require("jsonwebtoken");
const User  = require("../models/User");
const Donor = require("../models/Donor");
const NGO   = require("../models/NGO");
const Admin = require("../models/Admin");

const JWT_SECRET = process.env.JWT_SECRET || "foodshare_secret_key_2024";

async function resolveUserById(id) {
  if (!id || id === "admin_master_id") {
    if (id === "admin_master_id") {
      return { id: "admin_master_id", email: "admin@foodshare.org", name: "Platform Administrator", role: "admin" };
    }
    return null;
  }

  const [admin, ngo, donor, user] = await Promise.all([
    Admin.findById(id).select("-password").lean().catch(() => null),
    NGO.findById(id).select("-password").lean().catch(() => null),
    Donor.findById(id).select("-password").lean().catch(() => null),
    User.findById(id).select("-password").lean().catch(() => null),
  ]);

  if (admin) return { ...admin, id: admin._id, role: "admin" };
  if (ngo)   return { ...ngo, id: ngo._id, role: "ngo" };
  if (donor) return { ...donor, id: donor._id, role: "donor" };
  if (user)  return { ...user, id: user._id, role: user.role || "donor" };
  return null;
}

async function attachUserIfPresent(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    if (authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      const decoded = jwt.verify(token, JWT_SECRET);
      if (decoded?.id) {
        req.authUser = await resolveUserById(decoded.id);
      }
    }
  } catch (err) {
    // Token invalid or expired; leave req.authUser unset unless route enforces auth
  }
  next();
}

function requireAuth(req, res, next) {
  attachUserIfPresent(req, res, () => {
    if (!req.authUser) {
      return res.status(401).json({ success: false, message: "Authentication required. Please log in." });
    }
    next();
  });
}

function requireRoles(...roles) {
  return (req, res, next) => {
    requireAuth(req, res, () => {
      const userRole = (req.authUser?.role || "").toLowerCase();
      if (!roles.includes(userRole)) {
        return res.status(403).json({ success: false, message: "Access denied for your role." });
      }
      next();
    });
  };
}

module.exports = {
  attachUserIfPresent,
  requireAuth,
  requireRoles,
};
