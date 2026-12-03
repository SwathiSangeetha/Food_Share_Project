import { useState } from "react";
import { C, gradHero, gradAccent, Btn, Navbar } from "../shared";
import { smartGeocode, normalizeServiceCity, CITY_COORDS } from "../mapsUtil";
import { submitDonation } from "../api";

const FOOD_CATEGORIES = [
  "Rice",
  "Vegetables",
  "Cooked Meals",
  "Fruits",
  "Packaged Food",
  "Milk & Dairy",
  "Sweets & Desserts",
  "Other",
];

const UNITS = ["kg", "Packets", "Plates", "Boxes"];
const CITIES = ["Kanchipuram", "Sriperumbudur"];

const inputStyle = {
  width: "100%",
  padding: "13px 16px",
  borderRadius: 12,
  border: `1.5px solid ${C.purpleLight}55`,
  fontSize: 15,
  color: C.dark,
  background: C.white,
  outline: "none",
};

const labelStyle = { fontSize: 13, fontWeight: 600, color: C.mid, display: "block", marginBottom: 6 };

export default function DonorRegister({ navigate, user, onLogout }) {
  const [foodCategory, setFoodCategory] = useState("Cooked Meals");
  const [customFoodName, setCustomFoodName] = useState("");
  const [foodType, setFoodType] = useState("veg");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("kg");
  const [pickupAddress, setPickupAddress] = useState("");
  const [landmark, setLandmark] = useState("");
  const [selectedCity, setSelectedCity] = useState(normalizeServiceCity(user?.city) || "Kanchipuram");
  const [preparedAt, setPreparedAt] = useState("");
  const [foodCondition, setFoodCondition] = useState("Fresh");
  const [donorLat, setDonorLat] = useState(null);
  const [donorLng, setDonorLng] = useState(null);
  const [cleanCity, setCleanCity] = useState(selectedCity);
  const [geoMsg, setGeoMsg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const foodName = foodCategory === "Other" ? customFoodName.trim() : foodCategory;
    if (!foodName) {
      setError("Please enter the food type.");
      return;
    }
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Quantity must be greater than zero.");
      return;
    }
    if (!pickupAddress.trim()) {
      setError("Donor address is required.");
      return;
    }
    if (!preparedAt) {
      setError("Food preparation date and time are required.");
      return;
    }
    const prepDate = new Date(preparedAt);
    if (Number.isNaN(prepDate.getTime()) || prepDate.getTime() > Date.now() + 5 * 60 * 1000) {
      setError("Food preparation time cannot be in the future.");
      return;
    }
    if (foodCondition === "Spoiled") {
      setError("Spoiled food cannot be donated. Only fresh and safe-to-consume food can proceed.");
      return;
    }

    setLoading(true);
    try {
      const res = await submitDonation({
        donorName: user?.name || "Food Donor",
        donorEmail: (user?.email || "").toLowerCase(),
        donorPhone: user?.phone || "",
        foodName,
        foodCategory: foodName,
        foodType,
        quantity: qty,
        unit,
        foodCondition: "Fresh",
        cookedAt: prepDate.toISOString(),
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

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;900&family=DM+Sans:wght@400;500;600&display=swap');
        .donor-form-card { animation: slideUp 0.55s ease both; }
        @keyframes slideUp { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: translateY(0); } }
        input,select,textarea { font-family: 'DM Sans',sans-serif; }
      `}</style>

      <Navbar navigate={navigate} user={user} onLogout={onLogout} scrolled={false} />

      <div style={{ minHeight: "100vh", background: gradHero, padding: "110px 20px 60px" }}>
        <div className="donor-form-card" style={{ maxWidth: 760, margin: "0 auto", background: "rgba(255,255,255,0.97)", borderRadius: 28, padding: "36px", boxShadow: "0 24px 64px rgba(0,0,0,0.22)" }}>
          <div style={{ textAlign: "center", marginBottom: 28 }}>
            <div style={{ width: 58, height: 58, background: gradAccent, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30, margin: "0 auto 14px", boxShadow: `0 10px 26px ${C.pink}44` }}>🍱</div>
            <h1 style={{ fontFamily: "'Playfair Display',serif", fontSize: "clamp(26px,3vw,38px)", fontWeight: 900, color: C.dark }}>Add Food Donation</h1>
            <p style={{ color: C.muted, marginTop: 8, fontSize: 14 }}>Only Sriperumbudur and Kanchipuram are supported.</p>
          </div>

          <form onSubmit={handleSubmit} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={labelStyle}>Food Type *</label>
              <select value={foodCategory} onChange={e => setFoodCategory(e.target.value)} style={inputStyle}>
                {FOOD_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            {foodCategory === "Other" && (
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={labelStyle}>Custom Food Name *</label>
                <input value={customFoodName} onChange={e => setCustomFoodName(e.target.value)} placeholder="e.g. Biryani, Pongal" style={inputStyle} />
              </div>
            )}

            <div>
              <label style={labelStyle}>Veg / Non-veg</label>
              <select value={foodType} onChange={e => setFoodType(e.target.value)} style={inputStyle}>
                <option value="veg">Veg</option>
                <option value="nonveg">Non-veg</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>Service Area *</label>
              <select value={selectedCity} onChange={e => { setSelectedCity(e.target.value); setCleanCity(e.target.value); setDonorLat(null); setDonorLng(null); setGeoMsg(""); }} style={inputStyle}>
                {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            <div>
              <label style={labelStyle}>Quantity *</label>
              <input type="number" min="0" step="any" value={quantity} onChange={e => setQuantity(e.target.value)} placeholder="e.g. 25" style={inputStyle} />
            </div>

            <div>
              <label style={labelStyle}>Quantity Unit *</label>
              <select value={unit} onChange={e => setUnit(e.target.value)} style={inputStyle}>
                {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>

            <div style={{ gridColumn: "1 / -1" }}>
              <label style={labelStyle}>Donor Address *</label>
              <textarea value={pickupAddress} onChange={e => setPickupAddress(e.target.value)} rows={2} placeholder="House no, street, area" style={{ ...inputStyle, resize: "vertical" }} />
            </div>

            <div>
              <label style={labelStyle}>Landmark</label>
              <input value={landmark} onChange={e => setLandmark(e.target.value)} placeholder="Near bus stop, temple..." style={inputStyle} />
            </div>

            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <Btn type="button" onClick={verifyLocation} style={{ background: C.purplePale, color: C.purple, padding: "13px 18px", borderRadius: 12, fontSize: 13, width: "100%" }}>
                📍 Verify Location
              </Btn>
            </div>

            <div>
              <label style={labelStyle}>Food Preparation Date & Time *</label>
              <input type="datetime-local" value={preparedAt} onChange={e => setPreparedAt(e.target.value)} style={inputStyle} />
            </div>

            <div>
              <label style={labelStyle}>Food Condition *</label>
              <select value={foodCondition} onChange={e => setFoodCondition(e.target.value)} style={inputStyle}>
                <option value="Fresh">Fresh / Safe to consume</option>
                <option value="Spoiled">Spoiled / Unsafe</option>
              </select>
            </div>

            {geoMsg && <div style={{ gridColumn: "1 / -1", fontSize: 13, fontWeight: 600, color: geoMsg.startsWith("Location verified") ? "#2E7D32" : "#C62828" }}>{geoMsg}</div>}
            {error && <div style={{ gridColumn: "1 / -1", fontSize: 13, fontWeight: 600, color: "#C62828", background: "#FFEBEE", borderRadius: 12, padding: "12px 14px" }}>{error}</div>}

            <div style={{ gridColumn: "1 / -1" }}>
              <Btn type="submit" disabled={loading} style={{ background: gradAccent, color: C.white, padding: "15px", borderRadius: 14, fontSize: 16, width: "100%", boxShadow: `0 10px 28px ${C.pink}44` }}>
                {loading ? "Submitting…" : "Submit Donation →"}
              </Btn>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
