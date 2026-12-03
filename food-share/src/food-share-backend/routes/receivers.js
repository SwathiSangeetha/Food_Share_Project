const express  = require("express");
const Receiver = require("../models/Receiver");
const NGO      = require("../models/NGO");
const {
  haversineKm,
  validateServiceArea,
  buildCityRegex,
  SERVICE_CENTERS,
} = require("../utils/locationGuard");
const { evaluateNgos } = require("../utils/ngoMatcher");

const router = express.Router();

// ── ML Scoring ────────────────────────────────────────────────
function mlScore(receiver, donorLat, donorLng, qty, foodType) {
  let score = 100;

  const today = new Date().toISOString().split("T")[0];
  if (receiver.lastServedDate !== today) {
    receiver.servedToday = false;
  }

  if (receiver.servedToday) score -= 80;

  if (receiver.inNeed) score += 35;
  if (receiver.inNeed && receiver.needUrgency === "high")   score += 20;
  if (receiver.inNeed && receiver.needUrgency === "medium") score += 10;

  const accepts = Array.isArray(receiver.accepts) ? receiver.accepts : ["veg"];
  if (foodType === "nonveg" && receiver.type === "temple")   score -= 100;
  if (foodType === "nonveg" && receiver.type === "hospital") score -= 80;
  if (!accepts.includes(foodType) && !accepts.includes("nonveg")) score -= 60;

  if (qty >= 50 && receiver.type !== "ngo")      score -= 25;
  if (qty < 20  && receiver.type === "hospital") score += 10;

  const distKm = haversineKm(donorLat, donorLng, receiver.lat, receiver.lng);
  const distPenalty = Math.min(distKm * 8, 90);
  score -= distPenalty;

  return {
    score: Math.max(0, Math.round(score)),
    distanceKm: distKm,
  };
}

// ── GET /api/receivers/verified-ngos ──────────────────────────
// Returns ONLY registered and verified NGOs in Sriperumbudur & Kanchipuram.
// Kept cleanly separate from externally discovered Google Places temples & hospitals.
router.get("/verified-ngos", async (req, res) => {
  try {
    const {
      lat,
      lng,
      qty,
      quantity,
      unit,
      foodType = "veg",
      foodName = "",
      city,
    } = req.query;

    const areaCheck = validateServiceArea({
      city: city || undefined,
      lat: lat ? Number(lat) : undefined,
      lng: lng ? Number(lng) : undefined,
    });

    if (!areaCheck.valid) {
      return res.status(400).json({
        success: false,
        message: areaCheck.message,
        ngos: [],
      });
    }

    const donorLat = lat ? Number(lat) : areaCheck.lat;
    const donorLng = lng ? Number(lng) : areaCheck.lng;
    const donationQuantity = Number(quantity ?? qty) || 0;
    const hasDonationCriteria = Boolean(unit && donationQuantity > 0);

    const evaluated = await evaluateNgos({
      donorLat,
      donorLng,
      quantity: donationQuantity,
      unit,
      foodName,
      foodType,
      city: areaCheck.city,
    });

    const ngos = evaluated.map(n => ({
      ...n,
      eligible: hasDonationCriteria ? n.eligible : true,
      matchReasons: hasDonationCriteria ? n.matchReasons : undefined,
    }));

    res.json({
      success: true,
      count: ngos.length,
      serviceArea: ["Sriperumbudur", "Kanchipuram"],
      ngos,
    });
  } catch (err) {
    console.error("Verified NGOs fetch error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Legacy implementation retained below for reference but superseded by the matcher above.
// ── GET /api/receivers/verified-ngos (legacy) ─────────────────
router.get("/verified-ngos-legacy", async (req, res) => {
  try {
    const { lat, lng, qty, foodType, city } = req.query;

    const areaCheck = validateServiceArea({
      city: city || undefined,
      lat: lat ? Number(lat) : undefined,
      lng: lng ? Number(lng) : undefined,
    });

    const refCity = areaCheck.valid ? areaCheck.city : "Kanchipuram";
    const refLat = lat ? Number(lat) : SERVICE_CENTERS[refCity].lat;
    const refLng = lng ? Number(lng) : SERVICE_CENTERS[refCity].lng;
    const quantity = parseInt(qty) || 10;
    const fType = foodType || "veg";

    const cityRegex = city ? buildCityRegex(city) : buildCityRegex();

    // Fetch verified NGOs from both NGO collection (admin-approved) and verified NGO Receivers
    const [registeredNgos, receiverNgos] = await Promise.all([
      NGO.find({ verified: true, city: cityRegex }).lean(),
      Receiver.find({ type: "ngo", verified: true, active: { $ne: false }, city: cityRegex }).lean(),
    ]);

    const mergedMap = new Map();

    for (const n of registeredNgos) {
      const nLat = n.lat || SERVICE_CENTERS[n.city]?.lat || 12.8342;
      const nLng = n.lng || SERVICE_CENTERS[n.city]?.lng || 79.7036;
      const pseudoReceiver = {
        lat: nLat,
        lng: nLng,
        type: "ngo",
        accepts: n.foodType === "both" ? ["veg", "nonveg"] : ["veg"],
        servedToday: false,
        inNeed: Boolean(n.message),
        needUrgency: n.urgency || "medium",
      };
      const { score, distanceKm } = mlScore(pseudoReceiver, refLat, refLng, quantity, fType);
      const key = `${(n.orgName || "").toLowerCase().trim()}_${(n.city || "").toLowerCase().trim()}`;
      mergedMap.set(key, {
        _id: n._id,
        id: String(n._id),
        ngoId: String(n._id),
        source: "ngo",
        isExternal: false,
        verified: true,
        name: n.orgName,
        type: "ngo",
        city: n.city || refCity,
        address: n.pickupAddress || `${n.city || refCity}, Tamil Nadu`,
        lat: nLat,
        lng: nLng,
        phone: n.phone || "",
        contact: n.name || n.orgName,
        orgEmail: n.email,
        capacity: n.peopleCount || 100,
        accepts: pseudoReceiver.accepts,
        description: n.message || "Verified 12A registered NGO on FoodShare.",
        distanceKm,
        dist: distanceKm,
        score,
        servedToday: false,
        inNeed: Boolean(n.message),
        need: Boolean(n.message),
      });
    }

    for (const r of receiverNgos) {
      const key = `${(r.name || "").toLowerCase().trim()}_${(r.city || "").toLowerCase().trim()}`;
      if (mergedMap.has(key)) {
        const existing = mergedMap.get(key);
        existing.receiverId = String(r._id);
        continue;
      }
      const { score, distanceKm } = mlScore(r, refLat, refLng, quantity, fType);
      mergedMap.set(key, {
        _id: r._id,
        id: String(r._id),
        receiverId: String(r._id),
        source: "receiver",
        isExternal: false,
        verified: true,
        name: r.name,
        type: "ngo",
        city: r.city,
        address: r.address,
        lat: r.lat,
        lng: r.lng,
        phone: r.phone || "",
        contact: r.contact || "",
        capacity: r.capacity || 100,
        accepts: r.accepts || ["veg"],
        description: r.description || "",
        servedToday: Boolean(r.servedToday),
        inNeed: Boolean(r.inNeed),
        need: Boolean(r.inNeed),
        needMessage: r.needMessage || "",
        needUrgency: r.needUrgency || "medium",
        distanceKm,
        dist: distanceKm,
        score,
      });
    }

    const ngos = Array.from(mergedMap.values())
      .filter(n => n.distanceKm <= 40)
      .sort((a, b) => a.distanceKm - b.distanceKm || b.score - a.score);

    res.json({
      success: true,
      count: ngos.length,
      serviceArea: ["Sriperumbudur", "Kanchipuram"],
      ngos,
    });
  } catch (err) {
    console.error("Verified NGOs fetch error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── GET /api/receivers/nearby ─────────────────────────────────
// Restricted strictly to Sriperumbudur & Kanchipuram
router.get("/nearby", async (req, res) => {
  try {
    const { lat, lng, qty, foodType, city } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({ message: "lat and lng are required" });
    }

    const areaCheck = validateServiceArea({
      city,
      lat: Number(lat),
      lng: Number(lng),
    });

    if (!areaCheck.valid) {
      return res.status(400).json({ message: areaCheck.message, receivers: [] });
    }

    const donorLat = parseFloat(lat);
    const donorLng = parseFloat(lng);
    const quantity = parseInt(qty) || 10;
    const fType = foodType || "veg";

    const [allReceivers, verifiedNgos] = await Promise.all([
      Receiver.find({ active: { $ne: false }, city: buildCityRegex() }),
      NGO.find({ verified: true, city: buildCityRegex() }).lean(),
    ]);

    const scored = allReceivers.map(r => {
      const { score, distanceKm } = mlScore(r, donorLat, donorLng, quantity, fType);
      return {
        _id:          r._id,
        id:           r._id,
        receiverId:   r._id,
        source:       "receiver",
        isExternal:   false,
        name:         r.name,
        type:         r.type,
        city:         r.city,
        address:      r.address,
        lat:          r.lat,
        lng:          r.lng,
        phone:        r.phone,
        contact:      r.contact,
        capacity:     r.capacity,
        accepts:      r.accepts,
        description:  r.description,
        verified:     Boolean(r.verified),
        servedToday:  r.servedToday,
        inNeed:       r.inNeed,
        needMessage:  r.needMessage,
        needUrgency:  r.needUrgency,
        distanceKm,
        dist:         distanceKm,
        score,
        need:         r.inNeed,
        fromDB:       true,
      };
    });

    // Also merge verified registered NGOs from NGO collection if not already in Receiver
    const existingNames = new Set(scored.map(s => s.name.toLowerCase().trim()));
    for (const n of verifiedNgos) {
      if (existingNames.has((n.orgName || "").toLowerCase().trim())) continue;
      const nLat = n.lat || SERVICE_CENTERS[n.city]?.lat || 12.8342;
      const nLng = n.lng || SERVICE_CENTERS[n.city]?.lng || 79.7036;
      const pseudo = {
        lat: nLat,
        lng: nLng,
        type: "ngo",
        accepts: n.foodType === "both" ? ["veg", "nonveg"] : ["veg"],
        servedToday: false,
        inNeed: Boolean(n.message),
        needUrgency: n.urgency || "medium",
      };
      const { score, distanceKm } = mlScore(pseudo, donorLat, donorLng, quantity, fType);
      scored.push({
        _id: n._id,
        id: n._id,
        ngoId: n._id,
        source: "ngo",
        isExternal: false,
        name: n.orgName,
        type: "ngo",
        city: n.city,
        address: n.pickupAddress || `${n.city}, Tamil Nadu`,
        lat: nLat,
        lng: nLng,
        phone: n.phone,
        contact: n.name || n.orgName,
        orgEmail: n.email,
        capacity: n.peopleCount || 100,
        accepts: pseudo.accepts,
        description: n.message || "",
        verified: true,
        servedToday: false,
        inNeed: Boolean(n.message),
        need: Boolean(n.message),
        distanceKm,
        dist: distanceKm,
        score,
        fromDB: true,
      });
    }

    scored.sort((a, b) => b.score - a.score);
    const nearby = scored.filter(r => r.distanceKm <= 40);

    res.json({
      count:     nearby.length,
      donorLat,
      donorLng,
      receivers: nearby,
    });
  } catch (err) {
    console.error("ML nearby error:", err);
    res.status(500).json({ message: err.message });
  }
});

// ── GET /api/receivers — all (restricted to Sriperumbudur & Kanchipuram) ──
router.get("/", async (req, res) => {
  try {
    const { city } = req.query;
    const query = { city: buildCityRegex(city) };
    const receivers = await Receiver.find(query).sort({ city: 1, type: 1, name: 1 });
    res.json(receivers);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── POST /api/receivers/:id/served ───────────────────────────
router.post("/:id/served", async (req, res) => {
  try {
    const today = new Date().toISOString().split("T")[0];
    await Receiver.findByIdAndUpdate(req.params.id, {
      servedToday:    true,
      lastServedDate: today,
      inNeed:         false,
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ── POST /api/receivers/:id/need ─────────────────────────────
router.post("/:id/need", async (req, res) => {
  try {
    const { message, urgency } = req.body;
    await Receiver.findByIdAndUpdate(req.params.id, {
      inNeed:      true,
      needMessage: message,
      needUrgency: urgency || "medium",
      needPostedAt: new Date(),
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
