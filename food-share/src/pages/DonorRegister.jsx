import { useState, useRef, useEffect } from "react";
import { C, gradAccent, gradBanner, Btn, StepBar, Navbar, isValidPhone } from "../shared";
import { loadMaps, smartGeocode, discoverExternalPlaces, normalizeServiceCity } from "../mapsUtil";
import { fetchVerifiedNgos, submitDonation } from "../api";

const STEPS = ["Your details", "Food info", "Find & select org"];

const newFoodItem = () => ({
  id:       Date.now() + Math.random(),
  name:     "",
  quantity: "",
  unit:     "kg",
});

const iStyle = {
  padding: "12px 16px", borderRadius: 12, width: "100%", boxSizing: "border-box",
  border: `1.5px solid ${C.purpleLight}88`, fontSize: 15,
  fontFamily: "'DM Sans',sans-serif", color: C.dark,
  background: C.white, outline: "none", transition: "border-color 0.2s",
};

function Field({ label, type = "text", name, value, onChange, placeholder, required, hint }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>
        {label}{required && <span style={{ color: C.pink }}> *</span>}
      </label>
      {type === "textarea"
        ? <textarea name={name} value={value} onChange={onChange} placeholder={placeholder}
            required={required} rows={3}
            style={{ ...iStyle, resize: "vertical" }}
            onFocus={e => e.target.style.borderColor = C.purple}
            onBlur={e => e.target.style.borderColor = `${C.purpleLight}88`}
          />
        : <input type={type} name={name} value={value} onChange={onChange}
            placeholder={placeholder} required={required} style={iStyle}
            onFocus={e => e.target.style.borderColor = C.purple}
            onBlur={e => e.target.style.borderColor = `${C.purpleLight}88`}
          />
      }
      {hint && <span style={{ fontSize: 12, color: C.muted }}>{hint}</span>}
    </div>
  );
}

// ── Google Map showing donor pickup + Verified NGOs + External Temples/Hospitals ──
function LiveMap({ donorLat, donorLng, donorLabel, orgs, selectedOrgId }) {
  const mapRef = useRef(null);
  const mapObj = useRef(null);
  const markersRef = useRef([]);
  const [ready, setReady] = useState(false);

  useEffect(() => { loadMaps(() => setReady(true)); }, []);

  useEffect(() => {
    if (!ready || !mapRef.current || !donorLat || !window.google?.maps) return;

    if (!mapObj.current) {
      mapObj.current = new window.google.maps.Map(mapRef.current, {
        center: { lat: donorLat, lng: donorLng }, zoom: 13,
        mapTypeControl: false, streetViewControl: false, fullscreenControl: true,
      });
    }
    const map = mapObj.current;

    // Clear old markers
    markersRef.current.forEach(m => m.setMap(null));
    markersRef.current = [];

    const infoWin = new window.google.maps.InfoWindow();
    const PIN = { ngo: "#7B2FBE", temple: "#E91E8C", hospital: "#2E7D32" };
    const ICO = { ngo: "🏛️", temple: "🛕", hospital: "🏥" };

    const dp = new window.google.maps.Marker({
      position: { lat: donorLat, lng: donorLng }, map,
      icon: { path: window.google.maps.SymbolPath.CIRCLE, scale: 14, fillColor: "#1A0A2E", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 3 },
      zIndex: 25,
    });
    dp.addListener("click", () => {
      infoWin.setContent(`<div style="font-family:sans-serif;padding:6px"><b>📍 Your pickup</b><br/><small>${donorLabel}</small></div>`);
      infoWin.open(map, dp);
    });
    markersRef.current.push(dp);

    const bounds = new window.google.maps.LatLngBounds();
    bounds.extend({ lat: donorLat, lng: donorLng });

    orgs.forEach((r, i) => {
      if (!r.lat || !r.lng) return;
      const isSelected = (r.id || r.placeId) === selectedOrgId;
      const color = isSelected ? "#E91E8C" : PIN[r.type] || "#7B2FBE";
      bounds.extend({ lat: r.lat, lng: r.lng });

      const m = new window.google.maps.Marker({
        position: { lat: r.lat, lng: r.lng }, map,
        label: { text: String(i + 1), color: "#fff", fontSize: "11px", fontWeight: "700" },
        icon: {
          path: window.google.maps.SymbolPath.CIRCLE,
          scale: isSelected ? 17 : 12,
          fillColor: color,
          fillOpacity: 1,
          strokeColor: "#fff",
          strokeWeight: isSelected ? 3 : 2,
        },
        zIndex: isSelected ? 20 : 10,
      });
      markersRef.current.push(m);

      if (isSelected) {
        const line = new window.google.maps.Polyline({
          path: [{ lat: donorLat, lng: donorLng }, { lat: r.lat, lng: r.lng }],
          map, strokeColor: "#E91E8C", strokeOpacity: 0.9, strokeWeight: 3,
        });
        markersRef.current.push(line);
      }

      m.addListener("click", () => {
        const sourceBadge = r.isExternal ? "Google Maps Places" : "Verified FoodShare NGO";
        infoWin.setContent(
          `<div style="font-family:'DM Sans',sans-serif;padding:8px;min-width:220px">
            <b style="font-size:14px">${ICO[r.type] || "🏛️"} ${r.name}</b>
            <div style="color:#7B2FBE;font-size:11px;font-weight:700;margin-top:2px">${sourceBadge}</div>
            <div style="color:#555;font-size:12px;margin:4px 0">📍 ${r.address || r.city}</div>
            ${r.phone ? `<div style="color:#555;font-size:12px">📞 ${r.phone}</div>` : ""}
            <div style="color:#555;font-size:12px;margin-top:4px">📏 ${r.distanceKm} km away</div>
          </div>`
        );
        infoWin.open(map, m);
      });
    });

    if (orgs.length > 0) map.fitBounds(bounds, { padding: 60 });
  }, [ready, donorLat, donorLng, orgs, selectedOrgId]);

  return (
    <div>
      {(!ready || !donorLat) && (
        <div style={{ height: 340, borderRadius: 14, background: C.offWhite, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 10, border: `1px solid ${C.purpleLight}44` }}>
          <div style={{ width: 28, height: 28, borderRadius: "50%", border: `3px solid ${C.purpleLight}`, borderTopColor: C.pink, animation: "spin 1s linear infinite" }} />
          <span style={{ fontSize: 13, color: C.muted }}>{!ready ? "Loading Google Maps…" : "Locating your address…"}</span>
        </div>
      )}
      <div ref={mapRef} style={{ height: 340, borderRadius: 14, display: ready && donorLat ? "block" : "none", border: `1px solid ${C.purpleLight}44`, overflow: "hidden" }} />
      {ready && donorLat && (
        <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 12 }}>
          {[
            { col: "#1A0A2E", l: "Your Pickup" },
            { col: "#7B2FBE", l: "Verified NGO" },
            { col: "#E91E8C", l: "Temple / Selected" },
            { col: "#2E7D32", l: "Hospital" },
          ].map(x => (
            <div key={x.l} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: C.mid }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: x.col }} />{x.l}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Pipeline({ stages }) {
  return (
    <div style={{ background: C.offWhite, borderRadius: 14, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
      {stages.map((s, i) => (
        <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          <div style={{ width: 24, height: 24, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, background: s.status === "done" ? "#E8F5E9" : s.status === "active" ? C.purplePale : s.status === "error" ? "#FFEBEE" : "#F5F5F5" }}>
            {s.status === "done" ? "✅" : s.status === "active" ? <div style={{ width: 11, height: 11, borderRadius: "50%", border: `2px solid ${C.purpleLight}`, borderTopColor: C.pink, animation: "spin 1s linear infinite" }} /> : s.status === "error" ? "❌" : "⏸️"}
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: s.status === "done" ? "#2E7D32" : s.status === "active" ? C.purple : s.status === "error" ? "#C62828" : C.muted }}>{s.label}</div>
            {s.detail && <div style={{ fontSize: 11, color: C.muted, marginTop: 1 }}>{s.detail}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function DonorRegister({ navigate, user, onLogout }) {
  const defaultCity = normalizeServiceCity(user?.city) || "Kanchipuram";
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({
    name: user?.name || "",
    email: user?.email || "",
    phone: user?.phone || "",
    foodItems: [newFoodItem()],
    cookedDate: "",
    cookedTime: "",
    foodType: "veg",
    foodCondition: "Fresh",
    city: defaultCity,
    pickupAddress: "",
    landmark: "",
  });

  const [loading, setLoading]       = useState(false);
  const [step0Error, setStep0Error] = useState("");
  const [submitErr, setSubmitErr]   = useState("");

  // Discovery states (Verified NGOs separated from Google Places Temples & Hospitals)
  const [verifiedNgos, setVerifiedNgos]   = useState([]);
  const [externalOrgs, setExternalOrgs]   = useState([]);
  const [placesNotice, setPlacesNotice]   = useState("");
  const [selectedOrg, setSelectedOrg]     = useState(null);
  const [searchQuery, setSearchQuery]     = useState("");
  const [typeFilter, setTypeFilter]       = useState("all"); // all | ngo | temple | hospital

  const [donorPos, setDonorPos]         = useState(null);
  const [resolvedCity, setResolvedCity] = useState("");
  const [geoLabel, setGeoLabel]         = useState("");
  const [stages, setStages]             = useState([]);
  const [running, setRunning]           = useState(false);
  const [pipeErr, setPipeErr]           = useState("");
  const [pipeErrMsg, setPipeErrMsg]     = useState("");

  const handleStep0Continue = () => {
    setStep0Error("");
    if (!isValidPhone(form.phone)) {
      setStep0Error("Please enter a valid 10-digit mobile number (e.g. 9876543210).");
      return;
    }
    setStep(1);
  };

  const set = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

  const updateFoodItem = (id, field, value) => {
    setForm(f => ({ ...f, foodItems: f.foodItems.map(item => item.id === id ? { ...item, [field]: value } : item) }));
  };
  const addFoodItem = () => {
    setForm(f => ({ ...f, foodItems: [...f.foodItems, newFoodItem()] }));
  };
  const removeFoodItem = (id) => {
    setForm(f => ({ ...f, foodItems: f.foodItems.filter(item => item.id !== id) }));
  };

  const THRESHOLDS = { kg: 20, packets: 100, plates: 100, boxes: 100 };
  const primaryUnit = (form.foodItems[0]?.unit || "kg").toLowerCase();
  const foodSummaryQty  = form.foodItems.reduce((s, i) => s + (parseFloat(i.quantity) || 0), 0);
  const isHighVolume = foodSummaryQty > (THRESHOLDS[primaryUnit] ?? 0);
  const allFoodFilled   = form.foodItems.every(i => i.name.trim() && i.quantity);

  const combinedDT = form.cookedDate && form.cookedTime
    ? new Date(`${form.cookedDate}T${form.cookedTime}`) : null;

  const safety = (() => {
    if (!combinedDT) return null;
    const hrs = (new Date() - combinedDT) / 3600000;
    if (hrs < 0)  return { ok: false, msg: "⚠️ Cooked time is in the future." };
    if (hrs > 6)  return { ok: false, msg: "🚫 Food cooked more than 6 hours ago — not safe to donate." };
    if (hrs > 3)  return { ok: true, warn: true, msg: `✅ Safe but ageing (${Math.round(hrs)}h old) — deliver within 1 hour.` };
    return          { ok: true, msg: "✅ Food is fresh and safe to donate." };
  })();

  const upd = (idx, patch) => setStages(s => s.map((x, i) => i === idx ? { ...x, ...patch } : x));

  const runPipeline = async () => {
    setRunning(true);
    setVerifiedNgos([]);
    setExternalOrgs([]);
    setPlacesNotice("");
    setSelectedOrg(null);
    setDonorPos(null);
    setPipeErr("");
    setPipeErrMsg("");
    setSubmitErr("");

    setStages([
      { label: "Step 1 — Validating Sriperumbudur / Kanchipuram area", status: "waiting", detail: "" },
      { label: "Step 2 — Pinpointing pickup on Google Maps",           status: "waiting", detail: "" },
      { label: "Step 3 — Loading Registered & Verified NGOs (DB)",     status: "waiting", detail: "" },
      { label: "Step 4 — Discovering nearby Temples & Hospitals (Google Places)", status: "waiting", detail: "" },
    ]);

    try {
      upd(0, { status: "active", detail: `Validating "${form.city}" — "${form.pickupAddress}"…` });
      const geo = await smartGeocode(form.city, form.pickupAddress);

      if (geo.outOfServiceArea) {
        upd(0, { status: "error", detail: geo.error || "Outside Sriperumbudur & Kanchipuram service area" });
        setPipeErr("outside_area");
        setPipeErrMsg(geo.error || "FoodShare currently serves only Sriperumbudur and Kanchipuram.");
        setRunning(false);
        return;
      }

      const city = geo.city || form.city;
      upd(0, { status: "done", detail: `Verified service area: ${city}` });

      upd(1, { status: "active", detail: `Pinpointing pickup coordinates…` });
      setDonorPos({ lat: geo.lat, lng: geo.lng });
      setGeoLabel(geo.formattedAddress);
      setResolvedCity(city);
      upd(1, { status: "done", detail: `📍 ${geo.formattedAddress}` });

      const THRESHOLDS = { kg: 20, packets: 100, plates: 100, boxes: 100 };
      const primaryUnit = (form.foodItems[0]?.unit || "kg").toLowerCase();
      const threshold = THRESHOLDS[primaryUnit] ?? 0;
      const isHighVolume = foodSummaryQty > threshold;

      // Step 3: Registered & Verified NGOs from MongoDB (only for high volume)
      upd(2, { status: "active", detail: "Fetching registered & verified NGOs…" });
      let ngos = [];
      if (isHighVolume) {
        try {
          const ngoRes = await fetchVerifiedNgos({
            lat: geo.lat,
            lng: geo.lng,
            qty: foodSummaryQty || 10,
            foodType: form.foodType || "veg",
          });
          ngos = (ngoRes.ngos || []).map(n => ({
            ...n,
            id: n.id || n._id,
            isExternal: false,
            verified: true,
          }));
        } catch {
          upd(2, { status: "error", detail: "Backend not reachable on port 5000" });
          setPipeErr("network");
          setRunning(false);
          return;
        }
      }
      setVerifiedNgos(ngos);
      upd(2, { status: "done", detail: isHighVolume ? `${ngos.length} verified NGO(s) found nearby` : "Low quantity — skipping NGOs" });

      // Step 4: Externally Discovered Temples & Hospitals via Google Maps Places API
      upd(3, { status: "active", detail: "Searching Google Places for nearby temples & hospitals…" });
      const placesRes = await discoverExternalPlaces({ lat: geo.lat, lng: geo.lng, radiusMeters: 15000 });
      const externalList = placesRes.all || [];
      setExternalOrgs(externalList);
      if (placesRes.error) {
        setPlacesNotice(placesRes.error);
        upd(3, { status: "done", detail: `Google Places notice: ${placesRes.error}` });
      } else {
        upd(3, { status: "done", detail: `${placesRes.temples.length} temples & ${placesRes.hospitals.length} hospitals discovered via Google Places` });
      }

      // Default selection: nearest suitable organization (prefer nearest verified NGO, else nearest Google Places org)
      const combined = [...ngos, ...externalList].sort((a, b) => a.distanceKm - b.distanceKm);
      const suitableFirst = ngos.find(n => !n.servedToday) || combined[0] || null;
      setSelectedOrg(suitableFirst);
    } catch (err) {
      console.error(err);
      upd(0, { status: "error", detail: "Unexpected error during discovery." });
      setPipeErr("error");
    }

    setRunning(false);
  };

  const enterReview = () => {
    setStep(2);
    runPipeline();
  };

  // Filtered views for search + filter pills
  const q = searchQuery.toLowerCase().trim();
  const matchesFilter = (org) => {
    if (typeFilter !== "all" && org.type !== typeFilter) return false;
    if (!q) return true;
    return (
      (org.name || "").toLowerCase().includes(q) ||
      (org.address || "").toLowerCase().includes(q) ||
      (org.city || "").toLowerCase().includes(q)
    );
  };

  const filteredNgos = verifiedNgos.filter(matchesFilter).sort((a, b) => a.distanceKm - b.distanceKm);
  const filteredExternal = externalOrgs.filter(matchesFilter).sort((a, b) => a.distanceKm - b.distanceKm);
  const allFilteredForMap = [...filteredNgos, ...filteredExternal];

  const handleSaveDonation = async (sendRequest) => {
    setLoading(true);
    setSubmitErr("");
    if (form.foodCondition === "Spoiled") {
      setSubmitErr("Spoiled food cannot be donated.");
      setLoading(false);
      return;
    }

    try {
      const payload = {
        donorName: form.name,
        donorEmail: form.email,
        donorPhone: form.phone,
        foodName: foodSummaryName,
        foodItems: form.foodItems.map(i => ({
          name: i.name,
          quantity: Number(i.quantity) || 0,
          unit: i.unit,
        })),
        quantity: foodSummaryQty,
        unit: form.foodItems[0]?.unit || "kg",
        foodType: form.foodType,
        foodCondition: form.foodCondition,
        cookedAt: combinedDT?.toISOString(),
        pickupAddress: form.pickupAddress,
        location: resolvedCity || form.city,
        city: resolvedCity || form.city,
        landmark: form.landmark,
        donorLat: donorPos?.lat,
        donorLng: donorPos?.lng,
        sendRequest,
        selectedOrganization: selectedOrg
          ? {
              source: selectedOrg.isExternal ? "google_places" : selectedOrg.source || "ngo",
              ngoId: selectedOrg.ngoId || undefined,
              receiverId: selectedOrg.receiverId || undefined,
              placeId: selectedOrg.placeId || "",
              name: selectedOrg.name,
              type: selectedOrg.type,
              address: selectedOrg.address || "",
              city: selectedOrg.city || resolvedCity || form.city,
              phone: selectedOrg.phone || "",
              contact: selectedOrg.contact || "",
              orgEmail: selectedOrg.orgEmail || "",
              lat: selectedOrg.lat,
              lng: selectedOrg.lng,
              distanceKm: selectedOrg.distanceKm,
              verified: Boolean(selectedOrg.verified),
            }
          : undefined,
      };

      const res = await submitDonation(payload);
      if (!res.success) {
        setSubmitErr(res.message || "Failed to save donation.");
        setLoading(false);
        return;
      }

      setLoading(false);
      if (sendRequest && selectedOrg) {
        navigate("/match", {
          ...form,
          foodName: foodSummaryName,
          quantity: foodSummaryQty,
          unit: payload.unit,
          cookedAt: combinedDT?.toISOString() || "",
          mlResults: allFilteredForMap,
          matched: selectedOrg,
          donorLat: donorPos?.lat,
          donorLng: donorPos?.lng,
          geocodedAddress: geoLabel,
          resolvedCity: resolvedCity || form.city,
          donationRecord: res.donation,
          requestRecord: res.request,
        });
      } else {
        navigate("/view-ngo");
      }
    } catch (err) {
      setSubmitErr("Could not reach server. Please ensure backend is running.");
      setLoading(false);
    }
  };

  if (loading) return (
    <>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;900&family=DM+Sans:wght@400;500;600&display=swap');*{box-sizing:border-box;margin:0;padding:0}body{font-family:'DM Sans',sans-serif;background:${C.bg}}@keyframes spin{to{transform:rotate(360deg)}}@keyframes blink{0%,100%{opacity:1}50%{opacity:.3}}`}</style>
      <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: C.bg, gap: 24 }}>
        <div style={{ width: 60, height: 60, borderRadius: "50%", border: `4px solid ${C.purpleLight}`, borderTopColor: C.pink, animation: "spin 1s linear infinite" }} />
        <h2 style={{ fontFamily: "'Playfair Display',serif", fontSize: 26, fontWeight: 700, color: C.dark }}>Saving your food donation…</h2>
        {["📍 Verified Sriperumbudur / Kanchipuram location", "📋 Saving donation to MongoDB", "🔔 Sending request & notification"].map((t, i) => (
          <div key={i} style={{ fontSize: 14, color: C.muted, animation: `blink 1.5s ease ${i * .4}s infinite` }}>{t}</div>
        ))}
      </div>
    </>
  );

  const renderOrgCard = (org) => {
    const orgKey = org.id || org.placeId;
    const isSel = selectedOrg && (selectedOrg.id || selectedOrg.placeId) === orgKey;
    const icon = org.type === "ngo" ? "🏛️" : org.type === "temple" ? "🛕" : "🏥";

    return (
      <div
        key={orgKey}
        onClick={() => setSelectedOrg(org)}
        style={{
          padding: "12px 14px",
          borderRadius: 14,
          cursor: "pointer",
          background: isSel ? C.purplePale : C.white,
          border: `2px solid ${isSel ? C.purple : `${C.purpleLight}33`}`,
          transition: "all 0.2s",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
            <span style={{ fontSize: 15 }}>{icon}</span>
            <span style={{ fontSize: 14, fontWeight: 700, color: C.dark }}>{org.name}</span>
            <span style={{
              fontSize: 10, fontWeight: 700, borderRadius: 20, padding: "2px 8px",
              background: org.verified ? "#E8F5E9" : "#E3F2FD",
              color: org.verified ? "#2E7D32" : "#1565C0",
            }}>
              {org.verified ? "✅ Verified NGO" : `📍 Google Places · ${org.type}`}
            </span>
          </div>
          <div style={{ fontSize: 12, color: C.mid, marginBottom: 3 }}>
            📍 {org.address || org.city}
          </div>
          <div style={{ fontSize: 11, color: C.muted, display: "flex", gap: 12, flexWrap: "wrap" }}>
            <span>📏 <strong>{org.distanceKm} km</strong> away</span>
            <span>📞 {org.phone ? org.phone : "Contact not listed"}</span>
            {org.capacity && <span>👥 Capacity: {org.capacity}/day</span>}
          </div>
        </div>
        <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
          <span style={{
            padding: "5px 12px",
            borderRadius: 20,
            fontSize: 11,
            fontWeight: 700,
            background: isSel ? gradAccent : C.offWhite,
            color: isSel ? C.white : C.purple,
            border: isSel ? "none" : `1px solid ${C.purpleLight}66`,
          }}>
            {isSel ? "✓ Selected" : "Select"}
          </span>
          {org.score !== undefined && (
            <span style={{ fontSize: 11, fontWeight: 700, color: C.purple }}>Match {org.score}</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;900&family=DM+Sans:wght@400;500;600&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
        html,body{font-family:'DM Sans',sans-serif;background:${C.bg};color:${C.dark};overflow-x:hidden}
        input,textarea,select{width:100%;box-sizing:border-box}
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes fadeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        @keyframes blink{0%,100%{opacity:1}50%{opacity:.35}}
        @keyframes slideDown{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:translateY(0)}}
        .fade-in{animation:fadeIn .5s ease both}
        .food-row{animation:slideDown .3s ease both}
        @media(max-width:860px){.review-grid{grid-template-columns:1fr!important}}
      `}</style>

      <Navbar navigate={navigate} user={user} onLogout={onLogout} scrolled={true} />

      <div style={{ minHeight: "100vh", paddingTop: 80, background: C.bg }}>
        <div style={{ background: gradBanner, padding: "48px 40px 80px", textAlign: "center" }}>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: 3, color: "rgba(255,255,255,0.7)", textTransform: "uppercase" }}>Donate food · Sriperumbudur & Kanchipuram</span>
          <h1 style={{ fontFamily: "'Playfair Display',serif", fontSize: "clamp(28px,4vw,44px)", fontWeight: 700, color: C.white, marginTop: 10 }}>Share Your Extra Food</h1>
          <p style={{ color: "rgba(255,255,255,0.75)", marginTop: 10, fontSize: 16 }}>Find verified NGOs and Google Places temples & hospitals near you</p>
        </div>

        <div style={{ maxWidth: step === 2 ? 1060 : 640, margin: "-48px auto 60px", padding: "0 24px", transition: "max-width 0.4s ease" }}>
          <div style={{ background: C.white, borderRadius: 24, padding: "40px 42px", boxShadow: `0 24px 64px ${C.purple}18` }}>
            <StepBar steps={STEPS} current={step} />

            {/* ── STEP 0 ── */}
            {step === 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <h3 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: C.dark }}>Your details</h3>
                <Field label="Your name" name="name" value={form.name} onChange={set} placeholder="e.g. Ramesh Kumar / ABC Catering" required />
                <Field label="Email address" type="email" name="email" value={form.email} onChange={set} placeholder="your@email.com" required />
                <div>
                  <Field label="Phone number" type="tel" name="phone" value={form.phone} onChange={set} placeholder="9876543210" required hint="We'll send donation acceptance alerts here" />
                  <span style={{ fontSize: 11, color: C.muted, display: "block", marginTop: 4 }}>
                    📱 Must be a valid 10-digit mobile number.
                  </span>
                </div>

                {step0Error && (
                  <div style={{ color: "#C62828", background: "#FFEBEE", border: "1px solid #EF9A9A", padding: "10px 14px", borderRadius: 10, fontSize: 13, fontWeight: 600 }}>
                    ⚠️ {step0Error}
                  </div>
                )}

                <Btn onClick={handleStep0Continue} disabled={!form.name || !form.email || !form.phone}
                  style={{ background: gradAccent, color: C.white, padding: "14px", borderRadius: 12, fontSize: 15, marginTop: 8 }}>
                  Continue →
                </Btn>
              </div>
            )}

            {/* ── STEP 1 ── */}
            {step === 1 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <h3 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: C.dark }}>Food & pickup details</h3>

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>
                      Food items <span style={{ color: C.pink }}>*</span>
                      <span style={{ fontSize: 11, color: C.muted, fontWeight: 400, marginLeft: 8 }}>You can add multiple items</span>
                    </label>
                    {form.foodItems.length > 0 && (
                      <span style={{ fontSize: 12, color: C.purple, fontWeight: 600 }}>Total: ~{foodSummaryQty} units</span>
                    )}
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 36px", gap: 8, paddingLeft: 4 }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: C.muted, textTransform: "uppercase", letterSpacing: 0.5 }}>Food Name</span>
                    <span style={{ fontSize: 11, fontWeight: 600, color: C.muted, textTransform: "uppercase", letterSpacing: 0.5 }}>Qty</span>
                    <span style={{ fontSize: 11, fontWeight: 600, color: C.muted, textTransform: "uppercase", letterSpacing: 0.5 }}>Unit</span>
                    <span />
                  </div>

                  {form.foodItems.map((item, idx) => (
                    <div key={item.id} className="food-row" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 36px", gap: 8, alignItems: "center", background: C.offWhite, borderRadius: 12, padding: "10px 12px", border: `1.5px solid ${C.purpleLight}22` }}>
                      <input
                        value={item.name}
                        onChange={e => updateFoodItem(item.id, "name", e.target.value)}
                        placeholder={`e.g. ${["Sambar rice", "Chapati", "Biryani", "Dal", "Idli"][idx % 5]}`}
                        required
                        style={{ ...iStyle, padding: "10px 12px", background: C.white }}
                      />
                      <input
                        type="number" min="0.1" step="0.1"
                        value={item.quantity}
                        onChange={e => updateFoodItem(item.id, "quantity", e.target.value)}
                        placeholder="e.g. 5"
                        required
                        style={{ ...iStyle, padding: "10px 12px", background: C.white }}
                      />
                      <select
                        value={item.unit}
                        onChange={e => updateFoodItem(item.id, "unit", e.target.value)}
                        style={{ ...iStyle, padding: "10px 10px", background: C.white, cursor: "pointer" }}
                      >
                        <option value="kg">kg</option>
                        <option value="plates">plates</option>
                        <option value="litres">litres</option>
                        <option value="packets">packets</option>
                        <option value="boxes">boxes</option>
                        <option value="pieces">pieces</option>
                      </select>
                      {form.foodItems.length > 1 ? (
                        <button type="button" onClick={() => removeFoodItem(item.id)}
                          style={{ width: 30, height: 30, borderRadius: "50%", background: "#FFEBEE", border: "none", color: "#C62828", fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          ✕
                        </button>
                      ) : <div style={{ width: 30 }} />}
                    </div>
                  ))}

                  <button type="button" onClick={addFoodItem}
                    style={{ display: "flex", alignItems: "center", gap: 8, padding: "11px 16px", borderRadius: 10, background: C.white, border: `1.5px dashed ${C.purple}`, color: C.purple, cursor: "pointer", fontSize: 13, fontWeight: 600, width: "fit-content" }}
                  >
                    <span style={{ fontSize: 18, lineHeight: 1 }}>+</span> Add another food item
                  </button>
                </div>

                {/* Food type */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>Overall food type <span style={{ color: C.pink }}>*</span></label>
                  <div style={{ display: "flex", gap: 10 }}>
                    {[{ v: "veg", l: "🌿 All Vegetarian" }, { v: "nonveg", l: "🍗 Includes Non-veg" }].map(opt => (
                      <div key={opt.v} onClick={() => setForm(f => ({ ...f, foodType: opt.v }))} style={{ flex: 1, padding: "12px", borderRadius: 12, textAlign: "center", border: `2px solid ${form.foodType === opt.v ? C.purple : `${C.purpleLight}66`}`, background: form.foodType === opt.v ? C.purplePale : C.white, color: form.foodType === opt.v ? C.purple : C.muted, cursor: "pointer", fontWeight: 600, fontSize: 14 }}>{opt.l}</div>
                    ))}
                  </div>
                </div>

                {/* Food condition */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>Food condition <span style={{ color: C.pink }}>*</span></label>
                  <select name="foodCondition" value={form.foodCondition} onChange={set} required style={{ ...iStyle, cursor: "pointer" }}>
                    <option value="Fresh">Fresh</option>
                    <option value="Spoiled">Spoiled</option>
                  </select>
                  {form.foodCondition === "Spoiled" && (
                    <div style={{ background: "#FFEBEE", border: "1px solid #EF9A9A", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#C62828", fontWeight: 600 }}>
                      ⚠️ Spoiled food cannot be donated.
                    </div>
                  )}
                </div>

                {/* Date + Time */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>When was the food cooked? <span style={{ color: C.pink }}>*</span></label>
                  <div style={{ display: "flex", gap: 12 }}>
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: C.muted, textTransform: "uppercase", letterSpacing: 1 }}>📅 Date</span>
                      <input type="date" name="cookedDate" value={form.cookedDate} onChange={set} required max={new Date().toISOString().split("T")[0]} style={iStyle} />
                    </div>
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 600, color: C.muted, textTransform: "uppercase", letterSpacing: 1 }}>🕐 Time</span>
                      <input type="time" name="cookedTime" value={form.cookedTime} onChange={set} required style={iStyle} />
                    </div>
                  </div>
                  {safety && (
                    <div style={{ background: safety.ok ? (safety.warn ? "#FFF8E1" : "#E8F5E9") : "#FFEBEE", border: `1px solid ${safety.ok ? (safety.warn ? "#FFD54F" : "#A5D6A7") : "#EF9A9A"}`, borderRadius: 10, padding: "10px 14px", fontSize: 13, color: safety.ok ? (safety.warn ? "#E65100" : "#2E7D32") : "#C62828", fontWeight: 500 }}>{safety.msg}</div>
                  )}
                </div>

                {/* Restricted City Selector */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>
                    Service City <span style={{ color: C.pink }}>*</span>
                  </label>
                  <select name="city" value={form.city} onChange={set} required style={{ ...iStyle, cursor: "pointer" }}>
                    <option value="Kanchipuram">Kanchipuram</option>
                    <option value="Sriperumbudur">Sriperumbudur</option>
                  </select>
                  <span style={{ fontSize: 12, color: C.muted }}>
                    📍 Donations are currently restricted to Sriperumbudur and Kanchipuram only
                  </span>
                </div>

                <Field label="Full pickup address" type="textarea" name="pickupAddress" value={form.pickupAddress} onChange={set} placeholder="e.g. No 36/107, Gandhi Road, Kanchipuram 631501" required hint="Must be located within Sriperumbudur or Kanchipuram" />
                <Field label="Landmark (optional)" name="landmark" value={form.landmark} onChange={set} placeholder="e.g. Near bus stand, opposite temple" />

                <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
                  <Btn onClick={() => setStep(0)} style={{ flex: 1, background: C.purplePale, color: C.purple, padding: "14px", borderRadius: 12 }}>← Back</Btn>
                  <Btn onClick={enterReview}
                    disabled={!allFoodFilled || !form.cookedDate || !form.cookedTime || !form.pickupAddress || !form.city || (safety && !safety.ok) || form.foodCondition === "Spoiled"}
                    style={{ flex: 2, background: gradAccent, color: C.white, padding: "14px", borderRadius: 12 }}>
                    Discover nearby organizations →
                  </Btn>
                </div>
              </div>
            )}

            {/* ── STEP 2: Nearby Organization Discovery & Selection ── */}
            {step === 2 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                  <h3 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: C.dark }}>
                    Select Organization{resolvedCity ? ` · ${resolvedCity}` : ""}
                  </h3>
                  {geoLabel && (
                    <div style={{ fontSize: 12, background: "#E8F5E9", color: "#2E7D32", borderRadius: 20, padding: "5px 14px", fontWeight: 600 }}>
                      📍 {geoLabel}
                    </div>
                  )}
                </div>

                {stages.length > 0 && <Pipeline stages={stages} />}

                {pipeErr === "outside_area" && !running && (
                  <div style={{ background: "#FFEBEE", border: "1.5px solid #EF9A9A", borderRadius: 14, padding: "16px 18px", fontSize: 13, color: "#C62828" }}>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>📍 Outside Service Area</div>
                    <div style={{ marginBottom: 12 }}>{pipeErrMsg}</div>
                    <Btn onClick={() => setStep(1)} style={{ background: gradAccent, color: C.white, padding: "9px 18px", borderRadius: 50, fontSize: 13 }}>
                      ← Edit Pickup Address
                    </Btn>
                  </div>
                )}

                {pipeErr === "network" && !running && (
                  <div style={{ background: "#FFEBEE", border: "1px solid #EF9A9A", borderRadius: 14, padding: "14px 16px", fontSize: 13, color: "#C62828" }}>
                    Backend not reachable. Start the backend server and retry.{" "}
                    <Btn onClick={runPipeline} style={{ background: gradAccent, color: C.white, padding: "6px 14px", borderRadius: 30, fontSize: 12, marginLeft: 8 }}>Retry</Btn>
                  </div>
                )}

                {!pipeErr && (
                  <div className="review-grid" style={{ display: "grid", gridTemplateColumns: "1.15fr 0.85fr", gap: 22 }}>
                    {/* Left: Search, Filter, Separated Organization Lists */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      {/* Search & Filter Controls */}
                      <div style={{ display: "flex", flexDirection: "column", gap: 10, background: C.offWhite, padding: "14px", borderRadius: 14, border: `1px solid ${C.purpleLight}33` }}>
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={e => setSearchQuery(e.target.value)}
                          placeholder="Search nearby NGOs, temples, hospitals by name or address..."
                          style={{ ...iStyle, padding: "10px 14px", fontSize: 13 }}
                        />
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {[
                            { id: "all",      label: "All" },
                            { id: "ngo",      label: "🏛️ Verified NGOs" },
                            { id: "temple",   label: "🛕 Temples" },
                            { id: "hospital", label: "🏥 Hospitals" },
                          ].map(t => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setTypeFilter(t.id)}
                              style={{
                                padding: "6px 12px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer",
                                border: `1px solid ${typeFilter === t.id ? "transparent" : `${C.purpleLight}66`}`,
                                background: typeFilter === t.id ? gradAccent : C.white,
                                color: typeFilter === t.id ? C.white : C.mid,
                              }}
                            >
                              {t.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Section 1: Registered & Verified NGOs (from MongoDB) */}
                      {isHighVolume && (typeFilter === "all" || typeFilter === "ngo") && (
                        <div style={{ background: C.purplePale, borderRadius: 16, padding: "14px", border: `1px solid ${C.purpleLight}55` }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: C.purple, marginBottom: 10, display: "flex", justifyContent: "space-between" }}>
                            <span>✅ REGISTERED & VERIFIED NGOs ({filteredNgos.length})</span>
                            <span>FoodShare Registry</span>
                          </div>
                          {running ? (
                            <div style={{ fontSize: 12, color: C.muted, padding: "12px 0" }}>Loading verified NGOs…</div>
                          ) : filteredNgos.length === 0 ? (
                            <div style={{ fontSize: 12, color: C.muted, padding: "8px 0" }}>No verified NGOs match your filter.</div>
                          ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 230, overflowY: "auto" }}>
                              {filteredNgos.map(renderOrgCard)}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Section 2: Externally Discovered Temples & Hospitals (Google Maps Places API) */}
                      {(typeFilter === "all" || typeFilter === "temple" || typeFilter === "hospital") && (
                        <div style={{ background: "#F8FBFF", borderRadius: 16, padding: "14px", border: "1px solid #BBDEFB" }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: "#1565C0", marginBottom: 10, display: "flex", justifyContent: "space-between" }}>
                            <span>📍 NEARBY TEMPLES & HOSPITALS ({filteredExternal.length})</span>
                            <span>Google Places API</span>
                          </div>
                          {placesNotice && (
                            <div style={{ fontSize: 11, color: "#E65100", background: "#FFF8E1", padding: "8px 10px", borderRadius: 8, marginBottom: 8 }}>
                              ℹ️ {placesNotice}
                            </div>
                          )}
                          {running ? (
                            <div style={{ fontSize: 12, color: C.muted, padding: "12px 0" }}>Discovering places via Google Maps…</div>
                          ) : filteredExternal.length === 0 ? (
                            <div style={{ fontSize: 12, color: C.muted, padding: "8px 0" }}>
                              No external temples or hospitals discovered matching your search in {resolvedCity || form.city}.
                            </div>
                          ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 240, overflowY: "auto" }}>
                              {filteredExternal.map(renderOrgCard)}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Right: Map + Donation Summary */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: C.purple, marginBottom: 8, letterSpacing: 0.5 }}>
                          📍 GOOGLE MAP — {(resolvedCity || form.city).toUpperCase()}
                        </div>
                        <LiveMap
                          donorLat={donorPos?.lat}
                          donorLng={donorPos?.lng}
                          donorLabel={geoLabel}
                          orgs={allFilteredForMap}
                          selectedOrgId={selectedOrg ? (selectedOrg.id || selectedOrg.placeId) : null}
                        />
                      </div>

                      <div style={{ background: C.offWhite, borderRadius: 16, padding: "16px", border: `1px solid ${C.purpleLight}44`, fontSize: 13 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: C.purple, marginBottom: 8 }}>DONATION SUMMARY</div>
                        <div style={{ marginBottom: 6 }}><strong>Food:</strong> {foodSummaryName} (~{foodSummaryQty} {form.foodItems[0]?.unit || "kg"})</div>
                        <div style={{ marginBottom: 6 }}><strong>Type:</strong> {form.foodType === "veg" ? "Vegetarian" : "Includes Non-veg"}</div>
                        <div style={{ marginBottom: 6 }}><strong>Pickup:</strong> {form.pickupAddress} ({resolvedCity || form.city})</div>
                        <div>
                          <strong>Selected Org:</strong>{" "}
                          {selectedOrg ? `${selectedOrg.name} (${selectedOrg.distanceKm} km)` : "None selected (will post as Available)"}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {submitErr && (
                  <div style={{ background: "#FFEBEE", border: "1px solid #EF9A9A", borderRadius: 12, padding: "12px 14px", fontSize: 13, color: "#C62828", fontWeight: 600 }}>
                    ⚠️ {submitErr}
                  </div>
                )}

                <div style={{ display: "flex", gap: 12, borderTop: `1px solid ${C.purpleLight}33`, paddingTop: 20, flexWrap: "wrap" }}>
                  <Btn onClick={() => setStep(1)} style={{ flex: 1, minWidth: 120, background: C.purplePale, color: C.purple, padding: "14px", borderRadius: 12 }}>
                    ← Back
                  </Btn>
                  <Btn
                    onClick={() => handleSaveDonation(false)}
                    disabled={running || pipeErr === "outside_area" || pipeErr === "network"}
                    style={{ flex: 1.5, minWidth: 200, background: C.offWhite, color: C.purple, border: `1.5px solid ${C.purpleLight}`, padding: "14px", borderRadius: 12, fontSize: 14 }}
                  >
                    📦 Save as Available Donation
                  </Btn>
                  <Btn
                    onClick={() => handleSaveDonation(true)}
                    disabled={running || pipeErr === "outside_area" || pipeErr === "network" || !selectedOrg}
                    style={{ flex: 2.2, minWidth: 240, background: gradAccent, color: C.white, padding: "14px", borderRadius: 12, fontSize: 15, boxShadow: `0 6px 24px ${C.pink}44` }}
                  >
                    {selectedOrg ? `🚀 Send Request to ${selectedOrg.name}` : "Select an organization above"}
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
