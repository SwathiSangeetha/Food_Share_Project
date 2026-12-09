import { useState } from "react";
import { C, gradBanner, gradAccent, Btn, StepBar, Navbar } from "../shared";
import { smartGeocode, normalizeServiceCity, CITY_COORDS } from "../mapsUtil";
import { submitDonation, fetchNearbyDirectory } from "../api";

const FOOD_UNITS = ["kg", "Packets", "Plates", "Boxes"];
const CITIES = ["Kanchipuram", "Sriperumbudur"];
const STEPS = ["Your details", "Food info", "Review & map", "Matched NGO"];

const iStyle = {
  padding: "12px 16px",
  borderRadius: 12,
  width: "100%",
  boxSizing: "border-box",
  border: `1.5px solid ${C.purpleLight}88`,
  fontSize: 15,
  fontFamily: "'DM Sans',sans-serif",
  color: C.dark,
  background: C.white,
  outline: "none",
  transition: "border-color 0.2s",
};

export default function DonorRegister({ navigate, user, onLogout }) {
  const [step, setStep] = useState(1);

  // Step 1: Your details
  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [phone, setPhone] = useState(user?.phone || "");

  // Step 2: Food info
  const [foodItems, setFoodItems] = useState([{ name: "", qty: "", unit: "kg" }]);
  const [overallFoodType, setOverallFoodType] = useState("veg");
  const [cookedDate, setCookedDate] = useState("");
  const [cookedTime, setCookedTime] = useState("");

  // Step 3: Review & map
  const [pickupAddress, setPickupAddress] = useState("");
  const [landmark, setLandmark] = useState("");
  const [selectedCity, setSelectedCity] = useState(normalizeServiceCity(user?.city) || "Kanchipuram");
  const [donorLat, setDonorLat] = useState(null);
  const [donorLng, setDonorLng] = useState(null);
  const [cleanCity, setCleanCity] = useState(selectedCity);
  const [geoMsg, setGeoMsg] = useState("");

  // Step 4: Matched NGO
  const [matchedNgo, setMatchedNgo] = useState(null);
  const [nearbyNgos, setNearbyNgos] = useState([]);
  const [externalPlaces, setExternalPlaces] = useState([]);
  const [showExternalOnly, setShowExternalOnly] = useState(false);
  const [isNonVegNoMatch, setIsNonVegNoMatch] = useState(false);
  const [loadingMatch, setLoadingMatch] = useState(false);

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const addFoodItem = () => {
    setFoodItems([...foodItems, { name: "", qty: "", unit: "kg" }]);
  };

  const removeFoodItem = (index) => {
    if (foodItems.length > 1) {
      setFoodItems(foodItems.filter((_, i) => i !== index));
    }
  };

  const updateFoodItem = (index, field, value) => {
    const updated = [...foodItems];
    updated[index][field] = value;
    setFoodItems(updated);
  };

  const calculateTotalUnits = () => {
    return foodItems.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  };

  const isBelowNgoThreshold = () => {
    const totalQty = calculateTotalUnits();
    const primaryUnit = foodItems[0]?.unit || "kg";
    const thresholds = { kg: 20, Packets: 100, Plates: 100, Boxes: 100 };
    return totalQty <= (thresholds[primaryUnit] || 100);
  };

  const verifyLocation = async () => {
    setGeoMsg("");
    setError("");
    if (!pickupAddress.trim()) {
      setGeoMsg("Enter your pickup address first.");
      return null;
    }
    const fullAddress = [pickupAddress, landmark, selectedCity, "Tamil Nadu"].filter(Boolean).join(", ");
    const geo = await smartGeocode(selectedCity, fullAddress);
    if (geo.outOfServiceArea) {
      setGeoMsg(geo.error || "FoodShare currently serves only Sriperumbudur and Kanchipuram.");
      setDonorLat(null);
      setDonorLng(null);
      return null;
    }
    setDonorLat(geo.lat);
    setDonorLng(geo.lng);
    setCleanCity(geo.city || selectedCity);
    setGeoMsg(`Location verified: ${geo.city || selectedCity} (Lat: ${geo.lat.toFixed(4)}, Lng: ${geo.lng.toFixed(4)}).`);
    return geo;
  };

  const validateStep1 = () => {
    if (!name.trim()) return "Please enter your name.";
    if (!email.trim() || !email.includes("@")) return "Please enter a valid email address.";
    if (!phone.trim() || phone.length !== 10) return "Please enter a valid 10-digit phone number.";
    return null;
  };

  const validateStep2 = () => {
    const validItems = foodItems.filter(item => item.name.trim() && item.qty);
    if (validItems.length === 0) return "Please add at least one food item.";
    if (!cookedDate) return "Please select the cooking date.";
    if (!cookedTime) return "Please select the cooking time.";
    return null;
  };

  const validateStep3 = () => {
    if (!pickupAddress.trim()) return "Please enter your pickup address.";
    if (!donorLat || !donorLng) return "Please verify your location.";
    return null;
  };

  const handleContinue = async () => {
    setError("");
    if (step === 1) {
      const err = validateStep1();
      if (err) {
        setError(err);
        return;
      }
      setStep(2);
    } else if (step === 2) {
      const err = validateStep2();
      if (err) {
        setError(err);
        return;
      }
      setStep(3);
    } else if (step === 3) {
      if (!pickupAddress.trim()) {
        setError("Please enter your pickup address.");
        return;
      }

      let activeLat = donorLat;
      let activeLng = donorLng;
      let activeCity = cleanCity;

      // Auto-geocode via Google Maps if user hasn't clicked Verify Location yet
      if (!activeLat || !activeLng) {
        const geo = await verifyLocation();
        if (!geo) {
          setError("Please enter a valid pickup address in Sriperumbudur or Kanchipuram.");
          return;
        }
        activeLat = geo.lat;
        activeLng = geo.lng;
        activeCity = geo.city || selectedCity;
      }

      // Match donor's Google Maps lat & lng against foodshare/directories in MongoDB Atlas
      setLoadingMatch(true);
      try {
        const totalQty = calculateTotalUnits();
        const primaryUnit = foodItems[0]?.unit || "kg";
        const isNonVeg = overallFoodType === "nonveg";

        const dirRes = await fetchNearbyDirectory({
          lat: activeLat,
          lng: activeLng,
          qty: totalQty,
          unit: primaryUnit,
          foodType: overallFoodType,
          city: activeCity,
        });

        const results = dirRes.results || [];
        if (dirRes.success && results.length > 0) {
          const best = dirRes.bestMatch || results[0];
          setMatchedNgo(best);
          setNearbyNgos(results.slice(1, 5));
          setExternalPlaces(results.filter(r => r.type !== "NGO"));
          setShowExternalOnly(false);
          setIsNonVegNoMatch(false);
        } else {
          setMatchedNgo(null);
          setNearbyNgos([]);
          setExternalPlaces([]);
          setShowExternalOnly(false);
          setIsNonVegNoMatch(isNonVeg);
        }
        setStep(4);
      } catch (err) {
        console.error("Failed to load options:", err);
        setError("Could not query nearby organizations from database.");
      } finally {
        setLoadingMatch(false);
      }
    }
  };

  const handleBack = () => {
    setError("");
    if (step > 1) setStep(step - 1);
  };

  const handleSubmit = async () => {
    setError("");
    const err = validateStep3();
    if (err) {
      setError(err);
      return;
    }

    setLoading(true);
    try {
      const validItems = foodItems.filter(item => item.name.trim() && item.qty);
      const foodNames = validItems.map(item => item.name).join(", ");
      const primaryUnit = validItems[0]?.unit || "kg";
      const totalQty = calculateTotalUnits();

      const cookedDateTime = new Date(`${cookedDate}T${cookedTime}`);
      if (Number.isNaN(cookedDateTime.getTime())) {
        setError("Invalid date or time.");
        setLoading(false);
        return;
      }

      const res = await submitDonation({
        donorName: name,
        donorEmail: email.toLowerCase(),
        donorPhone: phone,
        foodName: foodNames,
        foodCategory: validItems[0]?.name || "Mixed Food",
        foodType: overallFoodType,
        quantity: totalQty,
        unit: primaryUnit,
        foodCondition: "Fresh",
        cookedAt: cookedDateTime.toISOString(),
        pickupAddress: pickupAddress.trim(),
        location: cleanCity,
        city: cleanCity,
        landmark: landmark.trim(),
        donorLat: donorLat ?? CITY_COORDS[cleanCity]?.lat,
        donorLng: donorLng ?? CITY_COORDS[cleanCity]?.lng,
        sendRequest: Boolean(matchedNgo),
        selectedOrganization: matchedNgo
          ? {
              source: "receiver",
              name: matchedNgo.name || matchedNgo.orgName,
              type: (matchedNgo.type || "ngo").toLowerCase(),
              address: matchedNgo.address || "",
              city: matchedNgo.city || cleanCity,
              phone: matchedNgo.phoneNumber || matchedNgo.phone || "",
              lat: matchedNgo.lat,
              lng: matchedNgo.lng,
              distanceKm: matchedNgo.distanceKm,
              verified: Boolean(matchedNgo.verified),
            }
          : undefined,
      });

      if (res.success) {
        navigate("/view-ngo");
      } else {
        setError(res.message || "Could not submit donation.");
      }
    } catch (err) {
      setError("Server error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const getFoodAgeWarning = () => {
    if (!cookedDate || !cookedTime) return null;
    const cookedDateTime = new Date(`${cookedDate}T${cookedTime}`);
    if (Number.isNaN(cookedDateTime.getTime())) return null;
    const hoursOld = (Date.now() - cookedDateTime.getTime()) / (1000 * 60 * 60);
    if (hoursOld > 4) {
      return { type: "warning", text: `Safe but ageing (${Math.floor(hoursOld)}h old) — deliver within 1 hour.` };
    }
    if (hoursOld > 2) {
      return { type: "info", text: `Fresh (${Math.floor(hoursOld)}h old) — deliver soon for best quality.` };
    }
    return { type: "success", text: "Freshly cooked — ready to donate!" };
  };

  const ageWarning = getFoodAgeWarning();

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;900&family=DM+Sans:wght@400;500;600;700&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
        html,body{font-family:'DM Sans',sans-serif;background:${C.bg};color:${C.dark};overflow-x:hidden}
        input,textarea,select{font-family:'DM Sans',sans-serif;box-sizing:border-box}
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes slideDown{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:translateY(0)}}
        .food-row{animation:slideDown .3s ease both}
        @media(max-width:760px){.review-grid{grid-template-columns:1fr!important}}
      `}</style>

      <Navbar navigate={navigate} user={user} onLogout={onLogout} scrolled={true} />

      <div style={{ minHeight: "100vh", paddingTop: 80, background: C.bg }}>
        {/* Previous gradBanner header */}
        <div style={{ background: gradBanner, padding: "48px 40px 80px", textAlign: "center" }}>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: 3, color: "rgba(255,255,255,0.7)", textTransform: "uppercase" }}>
            Donate food
          </span>
          <h1 style={{ fontFamily: "'Playfair Display',serif", fontSize: "clamp(28px,4vw,44px)", fontWeight: 700, color: C.white, marginTop: 10 }}>
            Share Your Extra Food
          </h1>
          <p style={{ color: "rgba(255,255,255,0.75)", marginTop: 10, fontSize: 16 }}>
            Add one or more food items · ML finds the best nearby receiver
          </p>
        </div>

        {/* Centered white card matching previous UI */}
        <div style={{ maxWidth: step === 4 ? 920 : 640, margin: "-48px auto 60px", padding: "0 24px", transition: "max-width 0.35s ease" }}>
          <div style={{ background: C.white, borderRadius: 24, padding: "40px 48px", boxShadow: `0 24px 64px ${C.purple}18` }}>
            <StepBar steps={STEPS} current={step - 1} />

            {/* ── STEP 1: Your details ── */}
            {step === 1 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <h3 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: C.dark, textAlign: "center" }}>
                  Your details
                </h3>

                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>
                    Your name <span style={{ color: C.pink }}>*</span>
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="e.g. Ramesh Kumar / ABC Catering"
                    style={iStyle}
                    onFocus={e => e.target.style.borderColor = C.purple}
                    onBlur={e => e.target.style.borderColor = `${C.purpleLight}88`}
                  />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>
                    Email address <span style={{ color: C.pink }}>*</span>
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="your@email.com"
                    style={iStyle}
                    onFocus={e => e.target.style.borderColor = C.purple}
                    onBlur={e => e.target.style.borderColor = `${C.purpleLight}88`}
                  />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>
                    Phone number <span style={{ color: C.pink }}>*</span>
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={e => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                    placeholder="9876543210"
                    maxLength={10}
                    style={iStyle}
                    onFocus={e => e.target.style.borderColor = C.purple}
                    onBlur={e => e.target.style.borderColor = `${C.purpleLight}88`}
                  />
                  <span style={{ fontSize: 12, color: C.muted }}>We'll send donation updates to this number</span>
                </div>

                {error && (
                  <div style={{ padding: "10px 14px", borderRadius: 10, fontSize: 13, fontWeight: 600, background: "#FFEBEE", color: "#C62828", border: "1px solid #EF9A9A" }}>
                    {error}
                  </div>
                )}

                <Btn
                  onClick={handleContinue}
                  style={{ background: gradAccent, color: C.white, padding: "14px", borderRadius: 12, fontSize: 15, marginTop: 8 }}
                >
                  Continue →
                </Btn>
              </div>
            )}

            {/* ── STEP 2: Food details (matches uploaded screenshot) ── */}
            {step === 2 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <h3 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: C.dark, textAlign: "center" }}>
                  Food details
                </h3>

                {/* Multi-food items */}
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>
                      Food items <span style={{ color: C.pink }}>*</span>
                      <span style={{ fontSize: 11, color: C.muted, fontWeight: 400, marginLeft: 8 }}>You can add multiple items</span>
                    </label>
                    <span style={{ fontSize: 12, color: C.purple, fontWeight: 600 }}>
                      Total: ~{calculateTotalUnits()} units
                    </span>
                  </div>

                  {/* Column headers */}
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 36px", gap: 8, paddingLeft: 4 }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: C.muted, textTransform: "uppercase", letterSpacing: 0.5, textAlign: "center" }}>Food Name</span>
                    <span style={{ fontSize: 11, fontWeight: 600, color: C.muted, textTransform: "uppercase", letterSpacing: 0.5, textAlign: "center" }}>Qty</span>
                    <span style={{ fontSize: 11, fontWeight: 600, color: C.muted, textTransform: "uppercase", letterSpacing: 0.5, textAlign: "center" }}>Unit</span>
                    <span />
                  </div>

                  {/* Rows */}
                  {foodItems.map((item, index) => (
                    <div key={index} className="food-row" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 36px", gap: 8, alignItems: "center", background: C.offWhite, borderRadius: 12, padding: "10px 12px", border: `1.5px solid ${C.purpleLight}22` }}>
                      <input
                        type="text"
                        value={item.name}
                        onChange={e => updateFoodItem(index, "name", e.target.value)}
                        placeholder={`e.g. ${["Sambar rice", "Chapati", "Biryani", "Dal", "Idli"][index % 5]}`}
                        style={{ ...iStyle, padding: "10px 12px", background: C.white }}
                        onFocus={e => e.target.style.borderColor = C.purple}
                        onBlur={e => e.target.style.borderColor = `${C.purpleLight}88`}
                      />
                      <input
                        type="number"
                        value={item.qty}
                        onChange={e => updateFoodItem(index, "qty", e.target.value)}
                        placeholder="e.g. 5"
                        min="1"
                        style={{ ...iStyle, padding: "10px 12px", background: C.white }}
                        onFocus={e => e.target.style.borderColor = C.purple}
                        onBlur={e => e.target.style.borderColor = `${C.purpleLight}88`}
                      />
                      <select
                        value={item.unit}
                        onChange={e => updateFoodItem(index, "unit", e.target.value)}
                        style={{ ...iStyle, padding: "10px 10px", background: C.white, cursor: "pointer" }}
                      >
                        {FOOD_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                      </select>
                      {foodItems.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => removeFoodItem(index)}
                          style={{ width: 30, height: 30, borderRadius: "50%", background: "#FFEBEE", border: "none", color: "#C62828", fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
                        >
                          ✕
                        </button>
                      ) : (
                        <div style={{ width: 30 }} />
                      )}
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={addFoodItem}
                    style={{ display: "flex", alignItems: "center", gap: 8, padding: "11px 16px", borderRadius: 10, background: C.white, border: `1.5px dashed ${C.purple}`, color: C.purple, cursor: "pointer", fontSize: 13, fontWeight: 600, fontFamily: "'DM Sans',sans-serif", width: "fit-content" }}
                    onMouseEnter={e => e.currentTarget.style.background = C.purplePale}
                    onMouseLeave={e => e.currentTarget.style.background = C.white}
                  >
                    <span style={{ fontSize: 18, lineHeight: 1 }}>+</span>
                    Add another food item
                  </button>
                </div>

                {/* Overall food type */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: C.mid, textAlign: "center" }}>
                    Overall food type <span style={{ color: C.pink }}>*</span>
                  </label>
                  <div style={{ display: "flex", gap: 10 }}>
                    {[
                      { v: "veg", l: "🌿 All Vegetarian" },
                      { v: "nonveg", l: "🍗 Includes Non-veg" },
                    ].map(opt => (
                      <div
                        key={opt.v}
                        onClick={() => setOverallFoodType(opt.v)}
                        style={{
                          flex: 1,
                          padding: "12px",
                          borderRadius: 12,
                          textAlign: "center",
                          border: `2px solid ${overallFoodType === opt.v ? C.purple : `${C.purpleLight}66`}`,
                          background: overallFoodType === opt.v ? C.purplePale : C.white,
                          color: overallFoodType === opt.v ? C.purple : C.muted,
                          cursor: "pointer",
                          fontWeight: 600,
                          fontSize: 14,
                          transition: "all 0.2s",
                        }}
                      >
                        {opt.l}
                      </div>
                    ))}
                  </div>
                  <span style={{ fontSize: 12, color: C.muted, textAlign: "center" }}>
                    If even one item is non-veg, select "Includes Non-veg"
                  </span>
                </div>

                {/* When was the food cooked? */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: C.mid, textAlign: "center" }}>
                    When was the food cooked? <span style={{ color: C.pink }}>*</span>
                  </label>
                  <div style={{ display: "flex", gap: 12 }}>
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: C.muted, textTransform: "uppercase", letterSpacing: 1, textAlign: "center" }}>
                        📅 Date
                      </span>
                      <input
                        type="date"
                        value={cookedDate}
                        onChange={e => setCookedDate(e.target.value)}
                        max={new Date().toISOString().split("T")[0]}
                        style={iStyle}
                        onFocus={e => e.target.style.borderColor = C.purple}
                        onBlur={e => e.target.style.borderColor = `${C.purpleLight}88`}
                      />
                    </div>
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: C.muted, textTransform: "uppercase", letterSpacing: 1, textAlign: "center" }}>
                        🕐 Time
                      </span>
                      <input
                        type="time"
                        value={cookedTime}
                        onChange={e => setCookedTime(e.target.value)}
                        style={iStyle}
                        onFocus={e => e.target.style.borderColor = C.purple}
                        onBlur={e => e.target.style.borderColor = `${C.purpleLight}88`}
                      />
                    </div>
                  </div>
                  {ageWarning && (
                    <div style={{
                      background: ageWarning.type === "warning" ? "#FFF8E1" : ageWarning.type === "info" ? "#E3F2FD" : "#E8F5E9",
                      border: `1px solid ${ageWarning.type === "warning" ? "#FFD54F" : ageWarning.type === "info" ? "#90CAF9" : "#A5D6A7"}`,
                      borderRadius: 10,
                      padding: "10px 14px",
                      fontSize: 13,
                      color: ageWarning.type === "warning" ? "#E65100" : ageWarning.type === "info" ? "#1565C0" : "#2E7D32",
                      fontWeight: 500,
                      textAlign: "center",
                    }}>
                      {ageWarning.type === "warning" ? "✅" : ageWarning.type === "info" ? "ℹ️" : "✅"} {ageWarning.text}
                    </div>
                  )}
                </div>

                {error && (
                  <div style={{ padding: "10px 14px", borderRadius: 10, fontSize: 13, fontWeight: 600, background: "#FFEBEE", color: "#C62828", border: "1px solid #EF9A9A" }}>
                    {error}
                  </div>
                )}

                <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
                  <Btn onClick={handleBack} style={{ flex: 1, background: C.purplePale, color: C.purple, padding: "14px", borderRadius: 12 }}>
                    ← Back
                  </Btn>
                  <Btn onClick={handleContinue} style={{ flex: 2, background: gradAccent, color: C.white, padding: "14px", borderRadius: 12 }}>
                    Continue →
                  </Btn>
                </div>
              </div>
            )}

            {/* ── STEP 3: Location & Review ── */}
            {step === 3 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <h3 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: C.dark, textAlign: "center" }}>
                  Pickup location & review
                </h3>

                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>
                    Your city / area <span style={{ color: C.pink }}>*</span>
                  </label>
                  <select
                    value={selectedCity}
                    onChange={e => {
                      setSelectedCity(e.target.value);
                      setCleanCity(e.target.value);
                      setDonorLat(null);
                      setDonorLng(null);
                      setGeoMsg("");
                    }}
                    style={{ ...iStyle, cursor: "pointer" }}
                  >
                    {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>
                    Full pickup address <span style={{ color: C.pink }}>*</span>
                  </label>
                  <textarea
                    value={pickupAddress}
                    onChange={e => setPickupAddress(e.target.value)}
                    rows={3}
                    placeholder="e.g. No 36/107, Gandhi Road, Kanchipuram 631501"
                    style={{ ...iStyle, resize: "vertical" }}
                    onFocus={e => e.target.style.borderColor = C.purple}
                    onBlur={e => e.target.style.borderColor = `${C.purpleLight}88`}
                  />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>Landmark (optional)</label>
                  <input
                    type="text"
                    value={landmark}
                    onChange={e => setLandmark(e.target.value)}
                    placeholder="e.g. Near bus stand, opposite temple"
                    style={iStyle}
                    onFocus={e => e.target.style.borderColor = C.purple}
                    onBlur={e => e.target.style.borderColor = `${C.purpleLight}88`}
                  />
                </div>

                <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                  <Btn
                    type="button"
                    onClick={verifyLocation}
                    style={{ background: C.purplePale, color: C.purple, padding: "11px 20px", borderRadius: 12, fontSize: 13, fontWeight: 700 }}
                  >
                    📍 Verify Location
                  </Btn>
                  {geoMsg && (
                    <span style={{ fontSize: 13, fontWeight: 600, color: geoMsg.startsWith("Location verified") ? "#2E7D32" : "#C62828" }}>
                      {geoMsg}
                    </span>
                  )}
                </div>

                <div style={{ background: C.purplePale, borderRadius: 16, padding: "18px", border: `1px solid ${C.purpleLight}66` }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: C.purple, marginBottom: 10 }}>YOUR DONATION SUMMARY</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, fontSize: 13 }}>
                    <div><span style={{ color: C.muted }}>Donor:</span> <strong>{name}</strong></div>
                    <div><span style={{ color: C.muted }}>Phone:</span> <strong>{phone}</strong></div>
                    <div><span style={{ color: C.muted }}>Food:</span> <strong>{foodItems.filter(i => i.name).map(i => i.name).join(", ")}</strong></div>
                    <div><span style={{ color: C.muted }}>Total:</span> <strong>{calculateTotalUnits()} {foodItems[0]?.unit}</strong></div>
                    <div><span style={{ color: C.muted }}>Type:</span> <strong>{overallFoodType === "veg" ? "Vegetarian" : "Includes Non-veg"}</strong></div>
                    <div><span style={{ color: C.muted }}>City:</span> <strong>{cleanCity}</strong></div>
                  </div>
                </div>

                {error && (
                  <div style={{ padding: "10px 14px", borderRadius: 10, fontSize: 13, fontWeight: 600, background: "#FFEBEE", color: "#C62828", border: "1px solid #EF9A9A" }}>
                    {error}
                  </div>
                )}

                <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
                  <Btn onClick={handleBack} style={{ flex: 1, background: C.purplePale, color: C.purple, padding: "14px", borderRadius: 12 }}>
                    ← Back
                  </Btn>
                  <Btn onClick={handleContinue} disabled={loadingMatch} style={{ flex: 2, background: gradAccent, color: C.white, padding: "14px", borderRadius: 12 }}>
                    {loadingMatch ? "Finding nearby receivers…" : "Find nearby receivers →"}
                  </Btn>
                </div>
              </div>
            )}

            {/* ── STEP 4: Matched NGO / External Places ── */}
            {step === 4 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <h3 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: C.dark, textAlign: "center" }}>
                  Matched Receiver · {cleanCity}
                </h3>

                {isNonVegNoMatch && (
                  <div style={{ background: "#FFEBEE", border: "1.5px solid #EF9A9A", borderRadius: 14, padding: "16px 18px", color: "#C62828", fontSize: 13, lineHeight: 1.6 }}>
                    <div style={{ fontWeight: 700, marginBottom: 6 }}>🚫 Non-Vegetarian Food — Quantity Below Threshold</div>
                    <div>• Non-veg food below NGO threshold cannot be served to temples or hospitals.</div>
                    <div>• Your donation will be added to the available pool for verified NGOs.</div>
                  </div>
                )}

                {showExternalOnly && !isNonVegNoMatch && (
                  <div style={{ background: "#FFF8E1", border: "1.5px solid #FFD54F", borderRadius: 14, padding: "16px 18px", color: "#E65100", fontSize: 13, lineHeight: 1.6 }}>
                    <div style={{ fontWeight: 700, marginBottom: 6 }}>📦 Small Quantity — Direct Delivery to Temples or Hospitals</div>
                    <div>• Please contact the organization below before travelling to confirm acceptance.</div>
                  </div>
                )}

                {!showExternalOnly && matchedNgo && (
                  <div style={{ background: C.purplePale, border: `1.5px solid ${C.purpleLight}`, borderRadius: 14, padding: "16px 18px", color: C.mid, fontSize: 13, lineHeight: 1.6 }}>
                    <strong style={{ color: C.purple }}>🤖 Smart Match Summary:</strong>{" "}
                    <strong>{matchedNgo.orgName || matchedNgo.name}</strong> is nearest ({matchedNgo.distanceKm?.toFixed(1) || "0.4"} km), verified, and available for {overallFoodType === "veg" ? "vegetarian" : "non-vegetarian"} food.
                  </div>
                )}

                <div className="review-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
                  <div style={{ background: C.offWhite, borderRadius: 16, padding: "18px", border: `1px solid ${C.purpleLight}44` }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: C.purple, marginBottom: 10 }}>YOUR DONATION</div>
                    {foodItems.filter(i => i.name).map((item, idx) => (
                      <div key={idx} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${C.purpleLight}22`, fontSize: 13 }}>
                        <span style={{ color: C.mid }}>#{idx + 1} {item.name}</span>
                        <span style={{ color: C.dark, fontWeight: 600 }}>{item.qty} {item.unit}</span>
                      </div>
                    ))}
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", fontSize: 13, fontWeight: 700, color: C.purple }}>
                      <span>Total quantity</span>
                      <span>~{calculateTotalUnits()} units</span>
                    </div>
                    <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>
                      📍 {pickupAddress}, {cleanCity}
                    </div>
                  </div>

                  <div style={{ background: C.offWhite, borderRadius: 16, padding: "18px", border: `1px solid ${C.purpleLight}44` }}>
                    {!showExternalOnly && matchedNgo ? (
                      <>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: C.purple }}>
                            BEST SUGGESTED {(matchedNgo.type || "NGO").toUpperCase()}
                          </span>
                          <span style={{ background: "#E8F5E9", color: "#2E7D32", padding: "2px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
                            ✅ {matchedNgo.distanceKm?.toFixed(1) ?? "0.0"} km
                          </span>
                        </div>
                        <div style={{ fontSize: 17, fontWeight: 700, color: C.dark, marginBottom: 6 }}>{matchedNgo.orgName || matchedNgo.name}</div>
                        <div style={{ fontSize: 12, color: C.mid, lineHeight: 1.7 }}>
                          <div>📍 {matchedNgo.address || matchedNgo.city}</div>
                          <div>🏙️ {matchedNgo.city}</div>
                          <div>📞 {matchedNgo.phoneNumber || matchedNgo.phone || "Not listed"}</div>
                        </div>

                        {nearbyNgos.length > 0 && (
                          <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${C.purpleLight}33` }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, marginBottom: 6 }}>OTHER NEARBY MATCHES (CLICK TO SELECT):</div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                              {nearbyNgos.map((alt) => (
                                <div
                                  key={alt._id || alt.id}
                                  onClick={() => setMatchedNgo(alt)}
                                  style={{ background: C.white, borderRadius: 8, padding: "8px 10px", border: `1px solid ${C.purpleLight}33`, fontSize: 12, cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}
                                >
                                  <span style={{ fontWeight: 600, color: C.dark }}>{alt.name} ({alt.type})</span>
                                  <span style={{ color: C.purple, fontWeight: 700 }}>{alt.distanceKm} km</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    ) : showExternalOnly ? (
                      <>
                        <div style={{ fontSize: 12, fontWeight: 700, color: C.purple, marginBottom: 8 }}>NEARBY TEMPLES & HOSPITALS</div>
                        {externalPlaces.length === 0 ? (
                          <div style={{ fontSize: 13, color: C.muted }}>No nearby temples or hospitals found.</div>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            {externalPlaces.slice(0, 4).map((place, idx) => (
                              <div key={idx} style={{ background: C.white, borderRadius: 10, padding: "10px 12px", border: `1px solid ${C.purpleLight}33`, fontSize: 12 }}>
                                <div style={{ fontWeight: 700, color: C.dark }}>{place.type === "temple" ? "🛕" : "🏥"} {place.name}</div>
                                <div style={{ color: C.muted }}>{place.address || place.city} · {place.distanceKm?.toFixed(1) || "0.5"} km</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <div style={{ fontSize: 13, color: C.muted }}>
                        Your donation will be added to the available pool for verified NGOs in {cleanCity}.
                      </div>
                    )}
                  </div>
                </div>

                {error && (
                  <div style={{ padding: "10px 14px", borderRadius: 10, fontSize: 13, fontWeight: 600, background: "#FFEBEE", color: "#C62828", border: "1px solid #EF9A9A" }}>
                    {error}
                  </div>
                )}

                <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
                  <Btn onClick={handleBack} style={{ flex: 1, background: C.purplePale, color: C.purple, padding: "14px", borderRadius: 12 }}>
                    ← Back
                  </Btn>
                  <Btn type="button" onClick={handleSubmit} disabled={loading} style={{ flex: 2, background: gradAccent, color: C.white, padding: "14px", borderRadius: 12 }}>
                    {loading ? "Submitting…" : "Submit Donation →"}
                  </Btn>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
