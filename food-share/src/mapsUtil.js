// ── Google Maps API Key ───────────────────────────────────────
export const GOOGLE_KEY = "AIzaSyDMSt0zVzU-LOmcHds0zNx4tFu0Xq35nxM";
// ─────────────────────────────────────────────────────────────

// ── Service Area: Strictly Sriperumbudur & Kanchipuram ONLY ───
export const SERVICE_CITIES = ["Kanchipuram", "Sriperumbudur"];

export const CITY_COORDS = {
  Kanchipuram:   { lat: 12.8342, lng: 79.7036 },
  Sriperumbudur: { lat: 12.9740, lng: 79.9460 },
};

// ── Known landmarks / areas mapped to their city ──────────────
const LANDMARK_TO_CITY = {
  // Kanchipuram city & core landmarks
  "kanchipuram":            "Kanchipuram",
  "kanchi":                 "Kanchipuram",
  "silk city":              "Kanchipuram",
  "kancheepuram":           "Kanchipuram",
  "ekambareswarar":         "Kanchipuram",
  "ekambaranathar":         "Kanchipuram",
  "kamakshi":               "Kanchipuram",
  "kamakshi amman":         "Kanchipuram",
  "varadharaja":            "Kanchipuram",
  "varadharaja perumal":    "Kanchipuram",
  "devaraja swami":         "Kanchipuram",
  "kailasanathar":          "Kanchipuram",
  "vaikunta perumal":       "Kanchipuram",
  "ulagalanda perumal":     "Kanchipuram",
  "chitragupta":            "Kanchipuram",
  "kachabeswarar":          "Kanchipuram",
  "kumarakottam":           "Kanchipuram",
  "onakanthan":             "Kanchipuram",
  "tiruttanka":             "Kanchipuram",
  "gandhi road":            "Kanchipuram",
  "car street":             "Kanchipuram",
  "gst road kanchipuram":   "Kanchipuram",
  "hospital road kanchipuram": "Kanchipuram",
  "nellukara street":       "Kanchipuram",
  "nethaji nagar":          "Kanchipuram",
  "vishnu kanchi":          "Kanchipuram",
  "shiva kanchi":           "Kanchipuram",
  "periya kanchipuram":     "Kanchipuram",
  "walajabad":              "Kanchipuram",
  "nambikkai illam":        "Kanchipuram",
  "ramakrishna mission":    "Kanchipuram",
  "government hospital kanchipuram": "Kanchipuram",
  "esi hospital kanchipuram":        "Kanchipuram",
  "631502":                 "Kanchipuram",
  "631501":                 "Kanchipuram",
  "631601":                 "Kanchipuram",
  "631606":                 "Kanchipuram",
  "631":                    "Kanchipuram",

  // Sriperumbudur / Sriperumbadur
  "sriperumbudur":          "Sriperumbudur",
  "sriperumbadur":          "Sriperumbudur",
  "sipcot":                 "Sriperumbudur",
  "ramanujar":              "Sriperumbudur",
  "ramanujar temple":       "Sriperumbudur",
  "adikesava perumal":      "Sriperumbudur",
  "oragadam":               "Sriperumbudur",
  "irungattukottai":        "Sriperumbudur",
  "sunguvarchatram":        "Sriperumbudur",
  "maduramangalam":         "Sriperumbudur",
  "vallakottai":            "Sriperumbudur",
  "rajalakshmi":            "Sriperumbudur",
  "rajalakshmi college":    "Sriperumbudur",
  "rajalakshmi engineering":"Sriperumbudur",
  "thandalam":              "Sriperumbudur",
  "rajiv gandhi national institute": "Sriperumbudur",
  "rgniyd":                 "Sriperumbudur",
  "nehru nagar sriperumbudur": "Sriperumbudur",
  "vergal":                 "Sriperumbudur",
  "karunakarya sriperumbudur": "Sriperumbudur",
  "602105":                 "Sriperumbudur",
  "602106":                 "Sriperumbudur",
  "602":                    "Sriperumbudur",
};

const BLOCKED_OUTSIDE_CITIES = [
  "coimbatore", "madurai", "trichy", "tiruchirappalli", "salem", "tirunelveli",
  "erode", "vellore", "thoothukudi", "thanjavur", "bangalore", "bengaluru",
  "hyderabad", "mumbai", "delhi", "kolkata", "pune", "pondicherry", "puducherry",
  "hosur", "nagercoil", "karur", "dindigul", "cuddalore", "villupuram",
];

// ── Detect city from any free-text address ────────────────────
export function detectCity(text) {
  const lower = (text || "").toLowerCase().trim();
  for (const [keyword, city] of Object.entries(LANDMARK_TO_CITY)) {
    if (lower.includes(keyword)) return city;
  }
  return null;
}

// ── Normalize city string to Kanchipuram or Sriperumbudur ─────
export function normalizeServiceCity(raw) {
  const lower = (raw || "").toLowerCase().trim();
  if (!lower) return null;
  if (lower.includes("kanchipuram") || lower.includes("kancheepuram")) return "Kanchipuram";
  if (lower.includes("sriperumbudur") || lower.includes("sriperumbadur")) return "Sriperumbudur";
  return detectCity(lower);
}

// ── Check if location is strictly within Sriperumbudur or Kanchipuram ──
export function isWithinServiceArea(lat, lng, cityOrAddress = "") {
  const text = (cityOrAddress || "").toLowerCase();
  for (const blocked of BLOCKED_OUTSIDE_CITIES) {
    if (text.includes(blocked)) {
      return {
        valid: false,
        reason: "FoodShare serves only Sriperumbudur and Kanchipuram.",
      };
    }
  }

  if (lat !== undefined && lng !== undefined && lat !== null && lng !== null) {
    const dK = haversine(lat, lng, CITY_COORDS.Kanchipuram.lat, CITY_COORDS.Kanchipuram.lng);
    const dS = haversine(lat, lng, CITY_COORDS.Sriperumbudur.lat, CITY_COORDS.Sriperumbudur.lng);
    if (dK > 30 && dS > 30) {
      return {
        valid: false,
        reason: `Location is outside Sriperumbudur and Kanchipuram (${Math.min(dK, dS)} km away from nearest service center).`,
      };
    }
    return {
      valid: true,
      city: dS <= dK ? "Sriperumbudur" : "Kanchipuram",
    };
  }

  const detected = normalizeServiceCity(cityOrAddress);
  if (!detected) {
    return {
      valid: false,
      reason: "Please select or enter an address in Sriperumbudur or Kanchipuram.",
    };
  }
  return { valid: true, city: detected };
}

// ── Load Google Maps SDK (Maps + Geometry + Places) ────────────
let googleLoaded = false;
let googleQueue  = [];

export function loadMaps(cb) {
  if (googleLoaded && window.google?.maps?.places) {
    cb();
    return;
  }
  googleQueue.push(cb);
  if (document.getElementById("gmaps-sdk")) return;
  const s   = document.createElement("script");
  s.id      = "gmaps-sdk";
  s.async   = true;
  s.src     = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_KEY}&libraries=geometry,places`;
  s.onload  = () => {
    googleLoaded = true;
    googleQueue.forEach(fn => fn());
    googleQueue = [];
  };
  s.onerror = () => {
    googleQueue.forEach(fn => fn());
    googleQueue = [];
  };
  document.head.appendChild(s);
}

// ── Master geocoding function (restricted to Sriperumbudur & Kanchipuram) ──
export async function smartGeocode(cityField, pickupAddress) {
  const combined = `${cityField || ""} ${pickupAddress || ""}`.toLowerCase();

  // Check explicit blocked city text upfront
  for (const blocked of BLOCKED_OUTSIDE_CITIES) {
    if (combined.includes(blocked)) {
      return {
        outOfServiceArea: true,
        error: "FoodShare currently serves only Sriperumbudur and Kanchipuram.",
      };
    }
  }

  const detectedCity = normalizeServiceCity(cityField) || detectCity(combined);

  await new Promise(res => loadMaps(res));

  const tryGeocode = (query) => new Promise(resolve => {
    if (!window.google?.maps?.Geocoder) { resolve(null); return; }
    new window.google.maps.Geocoder().geocode(
      { address: query },
      (results, status) => {
        if (status === "OK" && results?.[0]) {
          const loc = results[0].geometry.location;
          resolve({
            lat: loc.lat(),
            lng: loc.lng(),
            formattedAddress: results[0].formatted_address,
          });
        } else resolve(null);
      }
    );
  });

  const queries = [];
  if (pickupAddress?.trim()) {
    if (detectedCity) {
      queries.push(`${pickupAddress.trim()}, ${detectedCity}, Tamil Nadu, India`);
    }
    queries.push(`${pickupAddress.trim()}, Tamil Nadu, India`);
  }
  if (cityField?.trim()) {
    queries.push(`${cityField.trim()}, Tamil Nadu, India`);
  }
  if (detectedCity) {
    queries.push(`${detectedCity}, Tamil Nadu, India`);
  }

  let geoResult = null;
  for (const q of queries) {
    const r = await tryGeocode(q);
    if (r) { geoResult = r; break; }
  }

  if (geoResult) {
    const areaCheck = isWithinServiceArea(geoResult.lat, geoResult.lng, geoResult.formattedAddress);
    if (!areaCheck.valid) {
      return {
        outOfServiceArea: true,
        error: areaCheck.reason,
      };
    }
    const resolvedCity =
      normalizeServiceCity(cityField) ||
      detectCity(geoResult.formattedAddress) ||
      areaCheck.city;

    return {
      lat:              geoResult.lat,
      lng:              geoResult.lng,
      formattedAddress: geoResult.formattedAddress,
      city:             resolvedCity,
      method:           "geocoded",
      isApproximate:    false,
      outOfServiceArea: false,
    };
  }

  // Fallback to detected city coordinates when Geocoder cannot resolve offline/blocked
  if (detectedCity && CITY_COORDS[detectedCity]) {
    const coords = CITY_COORDS[detectedCity];
    return {
      lat:              coords.lat,
      lng:              coords.lng,
      formattedAddress: `${detectedCity}, Tamil Nadu`,
      city:             detectedCity,
      method:           "city-keyword",
      isApproximate:    true,
      outOfServiceArea: false,
    };
  }

  return {
    outOfServiceArea: true,
    error: "Please enter a valid pickup address in Sriperumbudur or Kanchipuram.",
  };
}

// ── Discover real Temples & Hospitals using Google Maps Places API ──
// Returns ONLY externally discovered places from Google Places (no fake details)
export async function discoverExternalPlaces({ lat, lng, radiusMeters = 15000 }) {
  await new Promise(res => loadMaps(res));

  if (!window.google?.maps?.places?.PlacesService) {
    return {
      temples: [],
      hospitals: [],
      all: [],
      error: "Google Maps Places library could not be initialized.",
    };
  }

  const container = document.createElement("div");
  const service = new window.google.maps.places.PlacesService(container);
  const center = new window.google.maps.LatLng(lat, lng);

  const searchCategory = (placeType, orgType) =>
    new Promise((resolve) => {
      service.nearbySearch(
        {
          location: center,
          radius: radiusMeters,
          type: placeType,
        },
        (results, status) => {
          if (status === window.google.maps.places.PlacesServiceStatus.OK && Array.isArray(results)) {
            resolve({ ok: true, results: results.map(r => ({ ...r, _orgType: orgType })) });
          } else if (status === window.google.maps.places.PlacesServiceStatus.ZERO_RESULTS) {
            resolve({ ok: true, results: [] });
          } else {
            resolve({ ok: false, status, results: [] });
          }
        }
      );
    });

  const getPlaceDetails = (placeId) =>
    new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 2500);
      service.getDetails(
        {
          placeId,
          fields: ["formatted_phone_number", "international_phone_number", "formatted_address", "name"],
        },
        (place, status) => {
          clearTimeout(timer);
          if (status === window.google.maps.places.PlacesServiceStatus.OK && place) {
            resolve(place);
          } else {
            resolve(null);
          }
        }
      );
    });

  const [templeRes, hospitalRes] = await Promise.all([
    searchCategory("hindu_temple", "temple"),
    searchCategory("hospital", "hospital"),
  ]);

  const apiErrors = [];
  if (!templeRes.ok) apiErrors.push(`Temples search: ${templeRes.status}`);
  if (!hospitalRes.ok) apiErrors.push(`Hospitals search: ${hospitalRes.status}`);

  const mapAndFilter = (rawList) => {
    const seen = new Set();
    const mapped = [];
    for (const p of rawList) {
      if (!p.place_id || seen.has(p.place_id)) continue;
      seen.add(p.place_id);
      const pLat = p.geometry?.location?.lat?.();
      const pLng = p.geometry?.location?.lng?.();
      if (pLat === undefined || pLng === undefined) continue;

      const addr = p.vicinity || p.formatted_address || "";
      const areaCheck = isWithinServiceArea(pLat, pLng, addr);
      if (!areaCheck.valid) continue;

      const distanceKm = haversine(lat, lng, pLat, pLng);
      mapped.push({
        id:          p.place_id,
        placeId:     p.place_id,
        source:      "google_places",
        isExternal:  true,
        verified:    false,
        name:        p.name,
        type:        p._orgType,
        address:     addr,
        city:        areaCheck.city,
        lat:         pLat,
        lng:         pLng,
        distanceKm,
        dist:        distanceKm,
        phone:       "",
        contact:     "",
        rating:      p.rating || null,
      });
    }
    return mapped.sort((a, b) => a.distanceKm - b.distanceKm);
  };

  const temples = mapAndFilter(templeRes.results).slice(0, 10);
  const hospitals = mapAndFilter(hospitalRes.results).slice(0, 10);

  // Enrich top nearest results with real phone numbers & full address from Google Places Details API
  const toEnrich = [...temples.slice(0, 6), ...hospitals.slice(0, 6)];
  await Promise.all(
    toEnrich.map(async (item) => {
      const details = await getPlaceDetails(item.placeId);
      if (details) {
        if (details.formatted_phone_number) item.phone = details.formatted_phone_number;
        if (details.formatted_address) item.address = details.formatted_address;
      }
    })
  );

  const all = [...temples, ...hospitals].sort((a, b) => a.distanceKm - b.distanceKm);

  return {
    temples,
    hospitals,
    all,
    error: apiErrors.length === 2 ? `Google Places API unavailable (${apiErrors.join("; ")})` : null,
  };
}

// ── Guess city from coordinates ───────────────────────────────
export function guessCityFromCoords(lat, lng) {
  const dK = haversine(lat, lng, CITY_COORDS.Kanchipuram.lat, CITY_COORDS.Kanchipuram.lng);
  const dS = haversine(lat, lng, CITY_COORDS.Sriperumbudur.lat, CITY_COORDS.Sriperumbudur.lng);
  return dS <= dK ? "Sriperumbudur" : "Kanchipuram";
}

// ── Haversine distance (km) ───────────────────────────────────
export function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 +
    Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) *
    Math.sin(dLng/2)**2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)) * 10) / 10;
}
