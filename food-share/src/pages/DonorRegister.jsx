import { useState } from "react";
import { C, gradHero, gradAccent, Btn, Navbar } from "../shared";
import { smartGeocode, normalizeServiceCity, CITY_COORDS, discoverExternalPlaces } from "../mapsUtil";
import { submitDonation, fetchVerifiedNgos } from "../api";

const FOOD_UNITS = ["kg", "Packets", "Plates", "Boxes"];
const CITIES = ["Kanchipuram", "Sriperumbudur"];

const FLOW_STEPS = [
  { number: 1, title: "Post your food", icon: "📋", color: "#7B1FA2" },
  { number: 2, title: "Discover nearby", icon: "📍", color: "#E65100" },
  { number: 3, title: "Two-way request", icon: "🤝", color: "#2E7D32" },
  { number: 4, title: "Food handover", icon: "🚚", color: "#1565C0" },
];

export default function DonorRegister({ navigate, user, onLogout }) {
  const [step, setStep] = useState(1);
  
  // Step 1: Your details
  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [phone, setPhone] = useState(user?.phone || "");
  
  // Step 2: Food info
  const [foodItems, setFoodItems] = useState([{ name: "", qty: "", unit: "Plates" }]);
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
    setFoodItems([...foodItems, { name: "", qty: "", unit: "Plates" }]);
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
    const primaryUnit = foodItems[0]?.unit || "Plates";
    const thresholds = { kg: 20, Packets: 100, Plates: 100, Boxes: 100 };
    return totalQty <= (thresholds[primaryUnit] || 100);
  };

  const verifyLocation = async () => {
    setGeoMsg("");
    setError("");
    if (!pickupAddress.trim()) {
      setGeoMsg("Enter your pickup address first.");
      return;
    }
    const fullAddress = [pickupAddress, landmark, selectedCity, "Tamil Nadu"].filter(Boolean).join(", ");
    const geo = await smartGeocode(selectedCity, fullAddress);
    if (geo.outOfServiceArea) {
      setGeoMsg(geo.error || "FoodShare currently serves only Sriperumbudur and Kanchipuram.");
      setDonorLat(null);
      setDonorLng(null);
      return;
    }
    setDonorLat(geo.lat);
    setDonorLng(geo.lng);
    setCleanCity(geo.city || selectedCity);
    setGeoMsg(`Location verified: ${geo.city || selectedCity}.`);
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
      const err = validateStep3();
      if (err) {
        setError(err);
        return;
      }
      
      // Load matched NGOs for step 4 - check NGO matches FIRST
      setLoadingMatch(true);
      try {
        const totalQty = calculateTotalUnits();
        const primaryUnit = foodItems[0]?.unit || "Plates";
        const isNonVeg = overallFoodType === "nonveg";
        const belowThreshold = isBelowNgoThreshold();
        
        // Always try to find NGO matches first
        const ngoRes = await fetchVerifiedNgos({ 
          lat: donorLat, 
          lng: donorLng, 
          qty: totalQty, 
          foodType: overallFoodType,
          city: cleanCity 
        });
        
        if (ngoRes.success && ngoRes.ngos && ngoRes.ngos.length > 0) {
          // NGO match found - show NGO details with donor info (4-step process)
          setMatchedNgo(ngoRes.ngos[0]);
          setNearbyNgos(ngoRes.ngos.slice(1, 4));
          setShowExternalOnly(false);
          setIsNonVegNoMatch(false);
        } else {
          // No NGO match - check if we can suggest temples/hospitals
          if (belowThreshold && !isNonVeg) {
            // Veg food below threshold - suggest temples/hospitals (no 4-step process)
            const placesRes = await discoverExternalPlaces({ 
              lat: donorLat, 
              lng: donorLng, 
              radiusMeters: 10000 
            });
            const filteredPlaces = (placesRes.all || []).filter(p => 
              p.type === "temple" || p.type === "hospital"
            );
            setExternalPlaces(filteredPlaces);
            setShowExternalOnly(true);
            setIsNonVegNoMatch(false);
          } else if (belowThreshold && isNonVeg) {
            // Non-veg below threshold - no options available
            setExternalPlaces([]);
            setShowExternalOnly(false);
            setIsNonVegNoMatch(true);
          } else {
            // Above threshold but no NGO match - add to available pool
            setExternalPlaces([]);
            setShowExternalOnly(false);
            setIsNonVegNoMatch(false);
          }
        }
        setStep(4);
      } catch (err) {
        console.error("Failed to load options:", err);
        setStep(4);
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
      const primaryUnit = validItems[0]?.unit || "Plates";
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
        sendRequest: true,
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
        .donor-form-card { animation: slideUp 0.55s ease both; }
        @keyframes slideUp { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: translateY(0); } }
        input,select,textarea { font-family: 'DM Sans',sans-serif; }
        .step-indicator { display: flex; gap: 8px; }
        .step-dot { width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px; transition: all 0.3s; }
        .step-dot.active { background: ${C.purple}; color: white; }
        .step-dot.completed { background: #E8F5E9; color: #2E7D32; }
        .step-dot.inactive { background: #F5F5F5; color: #9E9E9E; }
        .step-line { flex: 1; height: 2px; background: #E0E0E0; margin: 19px 0; }
        .step-line.completed { background: #2E7D32; }
      `}</style>

      <Navbar navigate={navigate} user={user} onLogout={onLogout} scrolled={false} />

      <div style={{ minHeight: "100vh", background: gradHero, padding: "110px 20px 60px" }}>
        <div className="donor-form-card" style={{ maxWidth: 800, margin: "0 auto", background: "rgba(255,255,255,0.98)", borderRadius: 32, padding: "48px", boxShadow: "0 24px 64px rgba(0,0,0,0.22)" }}>
          
          {/* 4-Step Flow Visualization */}
          <div style={{ marginBottom: 40 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              {FLOW_STEPS.map((flowStep, index) => (
                <div key={flowStep.number} style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 120 }}>
                  <div style={{
                    width: 48,
                    height: 48,
                    borderRadius: 12,
                    background: step >= flowStep.number ? flowStep.color : "#E0E0E0",
                    color: step >= flowStep.number ? C.white : "#9E9E9E",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 22,
                    fontWeight: 700,
                    transition: "all 0.3s",
                  }}>
                    {flowStep.icon}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 11, color: step >= flowStep.number ? flowStep.color : "#9E9E9E", textTransform: "uppercase", fontWeight: 700, marginBottom: 2 }}>
                      Step {flowStep.number}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: step >= flowStep.number ? C.dark : "#9E9E9E" }}>
                      {flowStep.title}
                    </div>
                  </div>
                  {index < FLOW_STEPS.length - 1 && (
                    <div style={{ fontSize: 20, color: step > flowStep.number ? flowStep.color : "#E0E0E0" }}>→</div>
                  )}
                </div>
              ))}
            </div>
          </div>
          
          {/* Step Indicators */}
          <div style={{ display: "flex", alignItems: "center", marginBottom: 40, gap: 8 }}>
            <div className={`step-dot ${step >= 1 ? 'active' : 'inactive'}`}>1</div>
            <div className={`step-line ${step > 1 ? 'completed' : ''}`}></div>
            <div className={`step-dot ${step === 2 ? 'active' : step > 2 ? 'completed' : 'inactive'}`}>2</div>
            <div className={`step-line ${step > 2 ? 'completed' : ''}`}></div>
            <div className={`step-dot ${step === 3 ? 'active' : step > 3 ? 'completed' : 'inactive'}`}>3</div>
            <div className={`step-line ${step > 3 ? 'completed' : ''}`}></div>
            <div className={`step-dot ${step === 4 ? 'active' : 'inactive'}`}>4</div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 32, flexWrap: "wrap", gap: 16 }}>
            <h1 style={{ fontFamily: "'Playfair Display',serif", fontSize: 28, fontWeight: 900, color: C.dark, margin: 0 }}>
              {step === 1 && "Your details"}
              {step === 2 && "Food info"}
              {step === 3 && "Review & map"}
              {step === 4 && "Matched NGO"}
            </h1>
            <div style={{ fontSize: 14, color: C.muted, fontWeight: 500 }}>
              Step {step} of 4
            </div>
          </div>

          {/* Step 1: Your details */}
          {step === 1 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              <div>
                <label style={{ fontSize: 14, fontWeight: 600, color: C.mid, display: "block", marginBottom: 8 }}>Your name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Enter your full name"
                  style={{
                    width: "100%",
                    padding: "16px 20px",
                    borderRadius: 16,
                    border: "2px solid #E8EAF6",
                    fontSize: 16,
                    color: C.dark,
                    background: "#F8F9FF",
                    outline: "none",
                    transition: "border-color 0.2s",
                  }}
                  onFocus={e => e.target.style.borderColor = C.purple}
                  onBlur={e => e.target.style.borderColor = "#E8EAF6"}
                />
              </div>

              <div>
                <label style={{ fontSize: 14, fontWeight: 600, color: C.mid, display: "block", marginBottom: 8 }}>Email address *</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="your@email.com"
                  style={{
                    width: "100%",
                    padding: "16px 20px",
                    borderRadius: 16,
                    border: "2px solid #E8EAF6",
                    fontSize: 16,
                    color: C.dark,
                    background: "#F8F9FF",
                    outline: "none",
                  }}
                  onFocus={e => e.target.style.borderColor = C.purple}
                  onBlur={e => e.target.style.borderColor = "#E8EAF6"}
                />
              </div>

              <div>
                <label style={{ fontSize: 14, fontWeight: 600, color: C.mid, display: "block", marginBottom: 8 }}>Phone number *</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={e => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  placeholder="9876543210"
                  maxLength={10}
                  style={{
                    width: "100%",
                    padding: "16px 20px",
                    borderRadius: 16,
                    border: "2px solid #E8EAF6",
                    fontSize: 16,
                    color: C.dark,
                    background: "#F8F9FF",
                    outline: "none",
                  }}
                  onFocus={e => e.target.style.borderColor = C.purple}
                  onBlur={e => e.target.style.borderColor = "#E8EAF6"}
                />
                <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>
                  We'll send donation updates to this number
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
                <Btn
                  onClick={handleContinue}
                  style={{
                    background: gradAccent,
                    color: C.white,
                    padding: "16px 40px",
                    borderRadius: 50,
                    fontSize: 16,
                    fontWeight: 700,
                    boxShadow: `0 8px 24px ${C.pink}44`,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  Continue →
                </Btn>
              </div>
            </div>
          )}

          {/* Step 2: Food info */}
          {step === 2 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
              {/* Food Items */}
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <label style={{ fontSize: 16, fontWeight: 700, color: C.dark }}>Food items</label>
                  <span style={{ fontSize: 13, color: C.muted, fontWeight: 500 }}>Total: ~{calculateTotalUnits()} units</span>
                </div>
                <div style={{ fontSize: 12, color: C.muted, marginBottom: 16 }}>(You can add multiple items)</div>
                
                <div style={{ background: "#F8F9FF", borderRadius: 16, padding: 20, border: "2px solid #E8EAF6" }}>
                  {/* Table Header */}
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr auto", gap: 12, marginBottom: 12, fontSize: 12, fontWeight: 700, color: C.muted, textTransform: "uppercase" }}>
                    <div>Food Name</div>
                    <div>Qty</div>
                    <div>Unit</div>
                    <div></div>
                  </div>
                  
                  {/* Food Items Rows */}
                  {foodItems.map((item, index) => (
                    <div key={index} style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr auto", gap: 12, marginBottom: 12, alignItems: "center" }}>
                      <input
                        type="text"
                        value={item.name}
                        onChange={e => updateFoodItem(index, "name", e.target.value)}
                        placeholder="e.g. Sambar rice"
                        style={{
                          padding: "12px 16px",
                          borderRadius: 12,
                          border: "1.5px solid #E8EAF6",
                          fontSize: 14,
                          background: C.white,
                          outline: "none",
                        }}
                      />
                      <input
                        type="number"
                        value={item.qty}
                        onChange={e => updateFoodItem(index, "qty", e.target.value)}
                        placeholder="2"
                        min="1"
                        style={{
                          padding: "12px 16px",
                          borderRadius: 12,
                          border: "1.5px solid #E8EAF6",
                          fontSize: 14,
                          background: C.white,
                          outline: "none",
                        }}
                      />
                      <select
                        value={item.unit}
                        onChange={e => updateFoodItem(index, "unit", e.target.value)}
                        style={{
                          padding: "12px 16px",
                          borderRadius: 12,
                          border: "1.5px solid #E8EAF6",
                          fontSize: 14,
                          background: C.white,
                          outline: "none",
                        }}
                      >
                        {FOOD_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                      </select>
                      {foodItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeFoodItem(index)}
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 10,
                            border: "none",
                            background: "#FFEBEE",
                            color: "#C62828",
                            fontSize: 18,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                  
                  <Btn
                    type="button"
                    onClick={addFoodItem}
                    style={{
                      background: C.purplePale,
                      color: C.purple,
                      padding: "12px 20px",
                      borderRadius: 12,
                      fontSize: 14,
                      fontWeight: 600,
                      width: "fit-content",
                      marginTop: 8,
                    }}
                  >
                    + Add another food item
                  </Btn>
                </div>
              </div>

              {/* Overall Food Type */}
              <div>
                <label style={{ fontSize: 16, fontWeight: 700, color: C.dark, display: "block", marginBottom: 12 }}>Overall food type</label>
                <div style={{ display: "flex", gap: 12, marginBottom: 8 }}>
                  <button
                    type="button"
                    onClick={() => setOverallFoodType("veg")}
                    style={{
                      flex: 1,
                      padding: "16px 24px",
                      borderRadius: 16,
                      border: `2px solid ${overallFoodType === "veg" ? C.purple : "#E8EAF6"}`,
                      background: overallFoodType === "veg" ? C.purplePale : C.white,
                      color: overallFoodType === "veg" ? C.purple : C.mid,
                      fontSize: 15,
                      fontWeight: 700,
                      cursor: "pointer",
                      transition: "all 0.2s",
                    }}
                  >
                    🌿 All Vegetarian
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverallFoodType("nonveg")}
                    style={{
                      flex: 1,
                      padding: "16px 24px",
                      borderRadius: 16,
                      border: `2px solid ${overallFoodType === "nonveg" ? C.purple : "#E8EAF6"}`,
                      background: overallFoodType === "nonveg" ? C.purplePale : C.white,
                      color: overallFoodType === "nonveg" ? C.purple : C.mid,
                      fontSize: 15,
                      fontWeight: 700,
                      cursor: "pointer",
                      transition: "all 0.2s",
                    }}
                  >
                    🍗 Includes Non-veg
                  </button>
                </div>
                <div style={{ fontSize: 12, color: C.muted }}>
                  If even one item is non-veg, select 'Includes Non-veg'
                </div>
              </div>

              {/* Cooking Time */}
              <div>
                <label style={{ fontSize: 16, fontWeight: 700, color: C.dark, display: "block", marginBottom: 12 }}>When was the food cooked?</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                  <div>
                    <input
                      type="date"
                      value={cookedDate}
                      onChange={e => setCookedDate(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "16px 20px",
                        borderRadius: 16,
                        border: "2px solid #E8EAF6",
                        fontSize: 15,
                        background: "#F8F9FF",
                        outline: "none",
                        color: C.dark,
                      }}
                    />
                  </div>
                  <div>
                    <input
                      type="time"
                      value={cookedTime}
                      onChange={e => setCookedTime(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "16px 20px",
                        borderRadius: 16,
                        border: "2px solid #E8EAF6",
                        fontSize: 15,
                        background: "#F8F9FF",
                        outline: "none",
                        color: C.dark,
                      }}
                    />
                  </div>
                </div>
                {ageWarning && (
                  <div style={{
                    marginTop: 12,
                    padding: "12px 16px",
                    borderRadius: 12,
                    fontSize: 13,
                    fontWeight: 600,
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    background: ageWarning.type === "warning" ? "#FFF8E1" : ageWarning.type === "info" ? "#E3F2FD" : "#E8F5E9",
                    color: ageWarning.type === "warning" ? "#E65100" : ageWarning.type === "info" ? "#1565C0" : "#2E7D32",
                    border: `1px solid ${ageWarning.type === "warning" ? "#FFE082" : ageWarning.type === "info" ? "#90CAF9" : "#A5D6A7"}`,
                  }}>
                    <span style={{ fontSize: 18 }}>{ageWarning.type === "warning" ? "⚠️" : ageWarning.type === "info" ? "ℹ️" : "✅"}</span>
                    {ageWarning.text}
                  </div>
                )}
              </div>

              {/* Navigation */}
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16 }}>
                <Btn
                  onClick={handleBack}
                  style={{
                    background: C.purplePale,
                    color: C.purple,
                    padding: "16px 32px",
                    borderRadius: 50,
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                >
                  ← Back
                </Btn>
                <Btn
                  onClick={handleContinue}
                  style={{
                    background: gradAccent,
                    color: C.white,
                    padding: "16px 40px",
                    borderRadius: 50,
                    fontSize: 16,
                    fontWeight: 700,
                    boxShadow: `0 8px 24px ${C.pink}44`,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  Continue →
                </Btn>
              </div>
            </div>
          )}

          {/* Step 3: Review & map */}
          {step === 3 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              {/* Service Area */}
              <div>
                <label style={{ fontSize: 14, fontWeight: 600, color: C.mid, display: "block", marginBottom: 8 }}>Service Area *</label>
                <select
                  value={selectedCity}
                  onChange={e => { setSelectedCity(e.target.value); setCleanCity(e.target.value); setDonorLat(null); setDonorLng(null); setGeoMsg(""); }}
                  style={{
                    width: "100%",
                    padding: "16px 20px",
                    borderRadius: 16,
                    border: "2px solid #E8EAF6",
                    fontSize: 16,
                    background: "#F8F9FF",
                    color: C.dark,
                    outline: "none",
                  }}
                >
                  {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              {/* Pickup Address */}
              <div>
                <label style={{ fontSize: 14, fontWeight: 600, color: C.mid, display: "block", marginBottom: 8 }}>Pickup address *</label>
                <textarea
                  value={pickupAddress}
                  onChange={e => setPickupAddress(e.target.value)}
                  rows={2}
                  placeholder="House no, street, area"
                  style={{
                    width: "100%",
                    padding: "16px 20px",
                    borderRadius: 16,
                    border: "2px solid #E8EAF6",
                    fontSize: 15,
                    background: "#F8F9FF",
                    outline: "none",
                    resize: "vertical",
                  }}
                />
              </div>

              {/* Landmark */}
              <div>
                <label style={{ fontSize: 14, fontWeight: 600, color: C.mid, display: "block", marginBottom: 8 }}>Landmark (optional)</label>
                <input
                  type="text"
                  value={landmark}
                  onChange={e => setLandmark(e.target.value)}
                  placeholder="Near bus stop, temple..."
                  style={{
                    width: "100%",
                    padding: "16px 20px",
                    borderRadius: 16,
                    border: "2px solid #E8EAF6",
                    fontSize: 15,
                    background: "#F8F9FF",
                    outline: "none",
                  }}
                />
              </div>

              {/* Verify Location */}
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <Btn
                  type="button"
                  onClick={verifyLocation}
                  style={{
                    background: C.purplePale,
                    color: C.purple,
                    padding: "14px 24px",
                    borderRadius: 14,
                    fontSize: 14,
                    fontWeight: 700,
                  }}
                >
                  📍 Verify Location
                </Btn>
                {geoMsg && (
                  <div style={{ fontSize: 13, fontWeight: 600, color: geoMsg.startsWith("Location verified") ? "#2E7D32" : "#C62828" }}>
                    {geoMsg}
                  </div>
                )}
              </div>

              {/* Review Summary */}
              <div style={{ background: "#F8F9FF", borderRadius: 16, padding: 24, border: "2px solid #E8EAF6" }}>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: C.dark, marginBottom: 16 }}>Review your donation</h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, fontSize: 14 }}>
                  <div><span style={{ color: C.muted }}>Name:</span> {name}</div>
                  <div><span style={{ color: C.muted }}>Phone:</span> {phone}</div>
                  <div><span style={{ color: C.muted }}>Food:</span> {foodItems.filter(i => i.name).map(i => i.name).join(", ")}</div>
                  <div><span style={{ color: C.muted }}>Total:</span> {calculateTotalUnits()} {foodItems[0]?.unit}</div>
                  <div><span style={{ color: C.muted }}>Type:</span> {overallFoodType === "veg" ? "Vegetarian" : "Includes Non-veg"}</div>
                  <div><span style={{ color: C.muted }}>City:</span> {cleanCity}</div>
                </div>
              </div>

              {error && (
                <div style={{
                  padding: "14px 18px",
                  borderRadius: 14,
                  fontSize: 13,
                  fontWeight: 600,
                  background: "#FFEBEE",
                  color: "#C62828",
                  border: "1px solid #EF9A9A",
                }}>
                  {error}
                </div>
              )}

              {/* Navigation */}
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16 }}>
                <Btn
                  onClick={handleBack}
                  style={{
                    background: C.purplePale,
                    color: C.purple,
                    padding: "16px 32px",
                    borderRadius: 50,
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                >
                  ← Back
                </Btn>
                <Btn
                  onClick={handleContinue}
                  disabled={loadingMatch}
                  style={{
                    background: gradAccent,
                    color: C.white,
                    padding: "16px 40px",
                    borderRadius: 50,
                    fontSize: 16,
                    fontWeight: 700,
                    boxShadow: `0 8px 24px ${C.pink}44`,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  {loadingMatch ? "Loading…" : "Continue →"}
                </Btn>
              </div>
            </div>
          )}

          {/* Step 4: Matched NGO */}
          {step === 4 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              {/* Match Info Banner - Non-veg Below Threshold */}
              {isNonVegNoMatch && (
                <div style={{
                  background: "linear-gradient(135deg, #FF5252 0%, #D32F2F 100%)",
                  borderRadius: 16,
                  padding: 20,
                  color: C.white,
                  fontSize: 13,
                  lineHeight: 1.6,
                }}>
                  <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 14 }}>Non-Vegetarian Food — Quantity Below Threshold</div>
                  <div>• Your donation is non-vegetarian and below NGO threshold</div>
                  <div>• Non-veg food cannot be served to temples or hospitals</div>
                  <div>• Please increase quantity or keep food vegetarian for temple/hospital donation</div>
                  <div>• Your donation will be added to the available pool for verified NGOs</div>
                </div>
              )}

              {/* Match Info Banner - Low Quantity (Veg) */}
              {showExternalOnly && !isNonVegNoMatch && (
                <div style={{
                  background: "linear-gradient(135deg, #FF9800 0%, #F57C00 100%)",
                  borderRadius: 16,
                  padding: 20,
                  color: C.white,
                  fontSize: 13,
                  lineHeight: 1.6,
                }}>
                  <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 14 }}>Small Quantity — Direct Delivery</div>
                  <div>• Your donation quantity is below NGO threshold</div>
                  <div>• Please deliver directly to nearby temples or hospitals</div>
                  <div>• Contact them before travelling to confirm acceptance</div>
                  <div>• Pack food safely to avoid spillage during transport</div>
                </div>
              )}

              {/* Match Info Banner - NGO Match */}
              {!showExternalOnly && matchedNgo && (
                <div style={{
                  background: "linear-gradient(135deg, #7B1FA2 0%, #9C27B0 100%)",
                  borderRadius: 16,
                  padding: 20,
                  color: C.white,
                  fontSize: 13,
                  lineHeight: 1.6,
                }}>
                  <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 14 }}>Smart Match Summary</div>
                  <div>• Small donation — any receiver eligible</div>
                  <div>• Food type is {overallFoodType === "veg" ? "vegetarian" : "non-vegetarian"}</div>
                  <div>• Only NGOs accepted for this donation</div>
                  <div>• {matchedNgo.orgName} is the nearest ({matchedNgo.distanceKm?.toFixed(1) || "0.4"} km), not served today, and confirmed need</div>
                </div>
              )}

              {/* Two Column Layout */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
                {/* Left: Your Donation */}
                <div style={{ background: "#F8F9FF", borderRadius: 20, padding: 24, border: "2px solid #E8EAF6" }}>
                  <h3 style={{ fontSize: 18, fontWeight: 900, color: C.dark, marginBottom: 20, textTransform: "uppercase", letterSpacing: 1 }}>YOUR DONATION</h3>
                  
                  {foodItems.filter(i => i.name).map((item, idx) => (
                    <div key={idx} style={{ marginBottom: 16, paddingBottom: 16, borderBottom: "1px solid #E8EAF6" }}>
                      <div style={{ fontSize: 14, color: C.muted, marginBottom: 4 }}>#{idx + 1} {item.name}</div>
                      <div style={{ fontSize: 24, fontWeight: 700, color: C.purple }}>{item.qty} {item.unit}</div>
                    </div>
                  ))}
                  
                  <div style={{ marginTop: 16, paddingTop: 16, borderTop: "2px solid #E8EAF6" }}>
                    <div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>Total quantity</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: C.dark }}>~{calculateTotalUnits()} units</div>
                  </div>

                  <div style={{ marginTop: 24, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, fontSize: 14 }}>
                    <div>
                      <div style={{ fontSize: 11, color: C.muted, textTransform: "uppercase", marginBottom: 2 }}>Donor</div>
                      <div style={{ fontWeight: 600 }}>{name}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: C.muted, textTransform: "uppercase", marginBottom: 2 }}>Food Type</div>
                      <div style={{ fontWeight: 600 }}>{overallFoodType === "veg" ? "Vegetarian" : "Includes Non-veg"}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: C.muted, textTransform: "uppercase", marginBottom: 2 }}>Date</div>
                      <div style={{ fontWeight: 600 }}>{cookedDate ? new Date(cookedDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "-"}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: C.muted, textTransform: "uppercase", marginBottom: 2 }}>Time</div>
                      <div style={{ fontWeight: 600 }}>{cookedTime || "-"}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: C.muted, textTransform: "uppercase", marginBottom: 2 }}>City</div>
                      <div style={{ fontWeight: 600 }}>{cleanCity}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: C.muted, textTransform: "uppercase", marginBottom: 2 }}>Pickup</div>
                      <div style={{ fontWeight: 600, fontSize: 12 }}>{pickupAddress}</div>
                    </div>
                  </div>
                </div>

                {/* Right: Map */}
                <div style={{ background: "#F8F9FF", borderRadius: 20, padding: 24, border: "2px solid #E8EAF6", minHeight: 400 }}>
                  <h3 style={{ fontSize: 18, fontWeight: 900, color: C.dark, marginBottom: 16, textTransform: "uppercase", letterSpacing: 1 }}>LOCATION MAP</h3>
                  <div style={{
                    width: "100%",
                    height: 300,
                    background: "#E8EAF6",
                    borderRadius: 12,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: C.muted,
                    fontSize: 14,
                    position: "relative",
                    overflow: "hidden",
                  }}>
                    <div style={{ textAlign: "center" }}>
                      <div style={{ fontSize: 32, marginBottom: 8 }}>🗺️</div>
                      <div>{cleanCity}, Tamil Nadu</div>
                      <div style={{ fontSize: 12, marginTop: 4 }}>{pickupAddress}</div>
                    </div>
                    {/* Simulated map markers */}
                    <div style={{ position: "absolute", top: "30%", left: "40%", fontSize: 20 }}>📍</div>
                    <div style={{ position: "absolute", top: "50%", left: "60%", fontSize: 16 }}>🏛️</div>
                    <div style={{ position: "absolute", top: "40%", left: "25%", fontSize: 16 }}>🏥</div>
                  </div>
                  <div style={{ marginTop: 12, fontSize: 12, color: C.muted, textAlign: "center" }}>
                    ML PIPELINE • {showExternalOnly ? externalPlaces.length : nearbyNgos.length + 1} receivers from DB
                  </div>
                </div>
              </div>

              {/* Packing Instructions (for low quantity) */}
              {showExternalOnly && (
                <div style={{ background: "#FFF8E1", borderRadius: 16, padding: 20, border: "2px solid #FFE082" }}>
                  <h4 style={{ fontSize: 16, fontWeight: 700, color: "#E65100", marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                    📦 Safe Packing Instructions
                  </h4>
                  <ul style={{ margin: 0, paddingLeft: 20, fontSize: 14, color: "#E65100", lineHeight: 1.8 }}>
                    <li>Use leak-proof containers with tight lids</li>
                    <li>Separate hot and cold items to maintain temperature</li>
                    <li>Use insulated bags or foil to keep food warm</li>
                    <li>Label containers with food name and date</li>
                    <li>Avoid overfilling containers to prevent spillage</li>
                    <li>Carry in a stable box or bag during transport</li>
                  </ul>
                </div>
              )}

              {/* Matched NGO Card */}
              {!showExternalOnly && matchedNgo && (
                <div style={{ background: C.white, borderRadius: 20, padding: 24, border: "2px solid #E8EAF6", boxShadow: "0 8px 24px rgba(0,0,0,0.06)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                    <div>
                      <div style={{ fontSize: 12, color: C.muted, textTransform: "uppercase", marginBottom: 4 }}>Matched NGO</div>
                      <h3 style={{ fontSize: 22, fontWeight: 900, color: C.dark, margin: 0 }}>{matchedNgo.orgName}</h3>
                    </div>
                    <span style={{ background: "#E8F5E9", color: "#2E7D32", padding: "6px 14px", borderRadius: 20, fontSize: 12, fontWeight: 700 }}>
                      ✅ Verified
                    </span>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16, marginBottom: 16 }}>
                    <div>
                      <div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>Distance from you</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: C.purple }}>{matchedNgo.distanceKm?.toFixed(1) || "0.4"} km</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>Location</div>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{matchedNgo.city}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>Contact person</div>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{matchedNgo.name || "Admin"}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>Phone</div>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{matchedNgo.phone || "N/A"}</div>
                    </div>
                  </div>

                  <div style={{ background: "#F8F9FF", borderRadius: 12, padding: 16, marginBottom: 16 }}>
                    <div style={{ fontSize: 12, color: C.muted, marginBottom: 4 }}>Capacity</div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: C.dark }}>{matchedNgo.peopleCount || 130} people/day</div>
                  </div>

                  <div style={{ fontSize: 13, color: C.mid, lineHeight: 1.5 }}>
                    <strong>Food summary:</strong> {calculateTotalUnits()} {foodItems[0]?.unit} of {foodItems.filter(i => i.name).map(i => i.name).join(", ")} • Cooked on {cookedDate ? new Date(cookedDate).toLocaleDateString("en-IN", { day: "numeric", month: "2-digit", year: "numeric" }) : "-"} {cookedTime}
                  </div>
                </div>
              )}

              {/* Nearby Temples & Hospitals (for low quantity) */}
              {showExternalOnly && (
                <div style={{ background: C.white, borderRadius: 20, padding: 24, border: "2px solid #E8EAF6", boxShadow: "0 8px 24px rgba(0,0,0,0.06)" }}>
                  <h3 style={{ fontSize: 18, fontWeight: 900, color: C.dark, marginBottom: 16, textTransform: "uppercase", letterSpacing: 1 }}>
                    Nearby Temples & Hospitals
                  </h3>
                  
                  {externalPlaces.length === 0 ? (
                    <div style={{ textAlign: "center", padding: 40, color: C.muted }}>
                      <div style={{ fontSize: 32, marginBottom: 8 }}>🔍</div>
                      <div>No nearby temples or hospitals found</div>
                      <div style={{ fontSize: 12, marginTop: 4 }}>Please try a different pickup location</div>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {externalPlaces.slice(0, 5).map((place, idx) => (
                        <div key={idx} style={{ 
                          background: "#F8F9FF", 
                          borderRadius: 14, 
                          padding: 16, 
                          border: "1.5px solid #E8EAF6",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 12,
                        }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                              <span style={{ fontSize: 18 }}>{place.type === "temple" ? "🛕" : "🏥"}</span>
                              <div style={{ fontWeight: 700, fontSize: 15, color: C.dark }}>{place.name}</div>
                            </div>
                            <div style={{ fontSize: 13, color: C.mid }}>{place.address || place.city}</div>
                            <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
                              📍 {place.distanceKm?.toFixed(1) || "0.5"} km away
                            </div>
                          </div>
                          <div style={{ 
                            background: "#FFF8E1", 
                            color: "#E65100", 
                            padding: "8px 14px", 
                            borderRadius: 10, 
                            fontSize: 12, 
                            fontWeight: 700,
                            textAlign: "center",
                            minWidth: 100,
                          }}>
                            Contact First
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ marginTop: 16, padding: 16, background: "#E3F2FD", borderRadius: 12, fontSize: 13, color: "#1565C0", lineHeight: 1.5 }}>
                    <strong>Important:</strong> Please call these organizations before travelling to confirm they can accept your food. FoodShare does not guarantee acceptance for external places.
                  </div>
                </div>
              )}

              {isNonVegNoMatch && (
                <div style={{ background: "#FFEBEE", borderRadius: 16, padding: 20, border: "2px solid #EF9A9A", textAlign: "center" }}>
                  <div style={{ fontSize: 32, marginBottom: 8 }}>🚫</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: "#C62828", marginBottom: 4 }}>No Accepting Organizations</div>
                  <div style={{ fontSize: 13, color: "#C62828", marginBottom: 12 }}>
                    Non-vegetarian food below NGO threshold cannot be served to temples or hospitals.
                  </div>
                  <div style={{ fontSize: 13, color: "#C62828" }}>
                    Your donation will be added to the available pool for verified NGOs to claim when they have capacity.
                  </div>
                </div>
              )}

              {!showExternalOnly && !isNonVegNoMatch && !matchedNgo && (
                <div style={{ background: "#FFF8E1", borderRadius: 16, padding: 20, border: "2px solid #FFE082", textAlign: "center" }}>
                  <div style={{ fontSize: 32, marginBottom: 8 }}>🔍</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: "#E65100", marginBottom: 4 }}>No NGOs matched</div>
                  <div style={{ fontSize: 13, color: "#E65100" }}>Your donation will be added to the available pool for nearby verified NGOs to claim.</div>
                </div>
              )}

              {error && (
                <div style={{
                  padding: "14px 18px",
                  borderRadius: 14,
                  fontSize: 13,
                  fontWeight: 600,
                  background: "#FFEBEE",
                  color: "#C62828",
                  border: "1px solid #EF9A9A",
                }}>
                  {error}
                </div>
              )}

              {/* Navigation */}
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16 }}>
                <Btn
                  onClick={handleBack}
                  style={{
                    background: C.purplePale,
                    color: C.purple,
                    padding: "16px 32px",
                    borderRadius: 50,
                    fontSize: 16,
                    fontWeight: 700,
                  }}
                >
                  ← Back
                </Btn>
                <Btn
                  type="button"
                  onClick={handleSubmit}
                  disabled={loading}
                  style={{
                    background: gradAccent,
                    color: C.white,
                    padding: "16px 40px",
                    borderRadius: 50,
                    fontSize: 16,
                    fontWeight: 700,
                    boxShadow: `0 8px 24px ${C.pink}44`,
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  {loading ? "Submitting…" : "Submit Donation →"}
                </Btn>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
