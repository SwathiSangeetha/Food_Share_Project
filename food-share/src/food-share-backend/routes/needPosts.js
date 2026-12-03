const express  = require("express");
const NeedPost = require("../models/NeedPost");
const Receiver = require("../models/Receiver");
const { validateServiceArea, buildCityRegex } = require("../utils/locationGuard");
const router   = express.Router();

// GET /api/needposts — active need posts for homepage (Sriperumbudur & Kanchipuram only)
router.get("/", async (req, res) => {
  try {
    const posts = await NeedPost.find({
      active: true,
      $or: [
        { city: buildCityRegex() },
        { location: buildCityRegex() },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(20);
    res.json(posts);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/needposts — NGO posts a need (restricted to Sriperumbudur & Kanchipuram)
router.post("/", async (req, res) => {
  try {
    const { receiverId, ngoName, type, message, location, city, lat, lng, urgency, peopleCount, contact } = req.body;
    const areaCheck = validateServiceArea({ city: city || location, address: location, lat, lng });
    if (!areaCheck.valid) {
      return res.status(400).json({ success: false, message: areaCheck.message });
    }
    const post = await NeedPost.create({
      receiver: receiverId,
      ngoName, type, message,
      location: location || areaCheck.city,
      city: areaCheck.city,
      lat: lat || areaCheck.lat,
      lng: lng || areaCheck.lng,
      urgency, peopleCount, contact, active: true,
    });
    // Also update the receiver's inNeed flag
    if (receiverId) {
      await Receiver.findByIdAndUpdate(receiverId, {
        inNeed: true,
        needMessage: message,
        needUrgency: urgency,
        needPostedAt: new Date(),
      });
    }
    res.json({ success: true, post });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;