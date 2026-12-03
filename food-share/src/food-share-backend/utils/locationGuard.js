// ── Service Area Restriction: Sriperumbudur & Kanchipuram ONLY ──

const SERVICE_CENTERS = {
  Kanchipuram: { lat: 12.8342, lng: 79.7036 },
  Sriperumbudur: { lat: 12.9740, lng: 79.9460 },
};

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

function normalizeServiceCity(raw) {
  const s = (raw || "").toString().trim().toLowerCase();
  if (!s) return null;
  if (s.includes("kanchipuram") || s.includes("kancheepuram") || s.includes("kanchi")) {
    return "Kanchipuram";
  }
  if (s.includes("sriperumbudur") || s.includes("sriperumbadur") || s.includes("sipcot") || s.includes("sunguvarchatram") || s.includes("irungattukottai") || s.includes("oragadam")) {
    return "Sriperumbudur";
  }
  return null;
}

function buildCityRegex(city) {
  const norm = normalizeServiceCity(city);
  if (norm === "Kanchipuram") return /kanch(i|ee)puram/i;
  if (norm === "Sriperumbudur") return /sriperumb(u|a)dur/i;
  return /(kanch(i|ee)puram|sriperumb(u|a)dur)/i;
}

// Reject explicit out-of-region city names in text
const BLOCKED_CITIES = [
  "coimbatore", "madurai", "trichy", "tiruchirappalli", "salem", "tirunelveli",
  "erode", "vellore", "thoothukudi", "thanjavur", "bangalore", "bengaluru",
  "hyderabad", "mumbai", "delhi", "kolkata", "pune", "pondicherry", "puducherry",
  "hosur", "nagercoil", "karur", "dindigul", "cuddalore", "villupuram",
];

function validateServiceArea({ city, address, lat, lng }) {
  const combinedText = `${city || ""} ${address || ""}`.toLowerCase();

  // If city is explicitly passed, it MUST resolve to Kanchipuram or Sriperumbudur
  if (city && city.trim()) {
    const norm = normalizeServiceCity(city);
    if (!norm) {
      return {
        valid: false,
        message: "FoodShare currently serves only Sriperumbudur and Kanchipuram.",
      };
    }
  }

  for (const blocked of BLOCKED_CITIES) {
    if (combinedText.includes(blocked)) {
      return {
        valid: false,
        message: "FoodShare currently serves only Sriperumbudur and Kanchipuram.",
      };
    }
  }

  if (lat !== undefined && lng !== undefined && lat !== null && lng !== null && !Number.isNaN(Number(lat)) && !Number.isNaN(Number(lng))) {
    const nLat = Number(lat);
    const nLng = Number(lng);
    const distK = haversineKm(nLat, nLng, SERVICE_CENTERS.Kanchipuram.lat, SERVICE_CENTERS.Kanchipuram.lng);
    const distS = haversineKm(nLat, nLng, SERVICE_CENTERS.Sriperumbudur.lat, SERVICE_CENTERS.Sriperumbudur.lng);

    // 30km radius around either city center covers the Sriperumbudur-Kanchipuram belt
    if (distK > 30 && distS > 30) {
      return {
        valid: false,
        message: "Selected location is outside our service area (Sriperumbudur and Kanchipuram only).",
      };
    }
    const nearestCity = distS <= distK ? "Sriperumbudur" : "Kanchipuram";
    return { valid: true, city: normalizeServiceCity(city) || nearestCity, lat: nLat, lng: nLng };
  }

  const resolved = normalizeServiceCity(city) || normalizeServiceCity(address);
  if (!resolved) {
    return {
      valid: false,
      message: "Please specify a valid location in Sriperumbudur or Kanchipuram.",
    };
  }

  return {
    valid: true,
    city: resolved,
    lat: SERVICE_CENTERS[resolved].lat,
    lng: SERVICE_CENTERS[resolved].lng,
  };
}

module.exports = {
  SERVICE_CENTERS,
  haversineKm,
  normalizeServiceCity,
  buildCityRegex,
  validateServiceArea,
};
