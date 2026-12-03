const express = require("express");
const Notification = require("../models/Notification");
const { attachUserIfPresent } = require("../middleware/authMiddleware");

const router = express.Router();
router.use(attachUserIfPresent);

// GET /api/notifications — fetch notifications for current user
router.get("/", async (req, res) => {
  try {
    const email = (req.authUser?.email || req.query.email || "").toLowerCase().trim();
    if (!email) {
      return res.json({ success: true, notifications: [], unreadCount: 0 });
    }

    const notifications = await Notification.find({ recipientEmail: email })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    const unreadCount = notifications.filter(n => !n.read).length;
    res.json({ success: true, notifications, unreadCount });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/notifications/mark-all-read
router.patch("/mark-all-read", async (req, res) => {
  try {
    const email = (req.authUser?.email || req.body.email || "").toLowerCase().trim();
    if (email) {
      await Notification.updateMany({ recipientEmail: email, read: false }, { $set: { read: true } });
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PATCH /api/notifications/:id/read
router.patch("/:id/read", async (req, res) => {
  try {
    await Notification.findByIdAndUpdate(req.params.id, { read: true });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
