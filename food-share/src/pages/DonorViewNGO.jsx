import { useState, useEffect } from "react";
import { C, gradAccent, gradBanner, Btn, Navbar } from "../shared";
import { CITY_COORDS, discoverExternalPlaces, normalizeServiceCity, smartGeocode } from "../mapsUtil";
import {
  fetchVerifiedNgos,
  fetchMyDonations,
  fetchDonorRequests,
  sendDonationRequest,
  updateDonationStatus,
  completeDonationRequest,
  fetchNotifications,
  markAllNotificationsRead,
} from "../api";

const STATUS_STYLE = {
  Available: { bg: "#E3F2FD", color: "#1565C0", border: "#90CAF9", icon: "📦" },
  Pending:   { bg: "#FFF8E1", color: "#E65100", border: "#FFE082", icon: "⏳" },
  Accepted:  { bg: "#E8F5E9", color: "#2E7D32", border: "#A5D6A7", icon: "✅" },
  Rejected:  { bg: "#FFEBEE", color: "#C62828", border: "#EF9A9A", icon: "❌" },
  Completed: { bg: "#EDE7F6", color: "#4A148C", border: "#D1C4E9", icon: "🎉" },
  Cancelled: { bg: "#F5F5F5", color: "#616161", border: "#E0E0E0", icon: "🚫" },
};

export default function DonorViewNGO({ navigate, user, onLogout }) {
  const [activeTab, setActiveTab]       = useState("orgs"); // "orgs" | "status"
  const [selectedCity, setSelectedCity] = useState(normalizeServiceCity(user?.city) || "Kanchipuram");
  const [addressSearch, setAddressSearch] = useState("");
  const [searchTerm, setSearchTerm]     = useState("");
  const [typeFilter, setTypeFilter]     = useState("all"); // all | ngo | temple | hospital

  const [verifiedNgos, setVerifiedNgos] = useState([]);
  const [externalOrgs, setExternalOrgs] = useState([]);
  const [placesNotice, setPlacesNotice] = useState("");
  const [loadingOrgs, setLoadingOrgs]   = useState(true);
  const [areaError, setAreaError]       = useState("");

  const [myDonations, setMyDonations]   = useState([]);
  const [myRequests, setMyRequests]     = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount]   = useState(0);

  // Modal state for "Donate to this Organization"
  const [modalOrg, setModalOrg]         = useState(null);
  const [selectedDonationId, setSelectedDonationId] = useState("");
  const [sendingReq, setSendingReq]     = useState(false);
  const [feedbackMsg, setFeedbackMsg]   = useState(null);

  const loadOrganizations = async (city = selectedCity, addr = addressSearch) => {
    setLoadingOrgs(true);
    setAreaError("");
    setPlacesNotice("");

    let refLat = CITY_COORDS[city]?.lat || 12.8342;
    let refLng = CITY_COORDS[city]?.lng || 79.7036;

    if (addr.trim()) {
      const geo = await smartGeocode(city, addr);
      if (geo.outOfServiceArea) {
        setAreaError(geo.error || "Search restricted to Sriperumbudur and Kanchipuram only.");
        setVerifiedNgos([]);
        setExternalOrgs([]);
        setLoadingOrgs(false);
        return;
      }
      refLat = geo.lat;
      refLng = geo.lng;
    }

    try {
      const ngoRes = await fetchVerifiedNgos({ lat: refLat, lng: refLng, city });
      setVerifiedNgos((ngoRes.ngos || []).map(n => ({ ...n, isExternal: false, verified: true })));
    } catch (err) {
      console.error("Failed to fetch verified NGOs:", err);
    }

    const placesRes = await discoverExternalPlaces({ lat: refLat, lng: refLng, radiusMeters: 15000 });
    setExternalOrgs(placesRes.all || []);
    if (placesRes.error) {
      setPlacesNotice(placesRes.error);
    }
    setLoadingOrgs(false);
  };

  const loadDonorTracking = async () => {
    if (!user?.email) return;
    try {
      const [donRes, reqRes, notifRes] = await Promise.all([
        fetchMyDonations(user.email),
        fetchDonorRequests(user.email),
        fetchNotifications(user.email),
      ]);
      if (donRes.success) setMyDonations(donRes.donations || []);
      if (reqRes.success) setMyRequests(reqRes.requests || []);
      if (notifRes.success) {
        setNotifications(notifRes.notifications || []);
        setUnreadCount(notifRes.unreadCount || 0);
      }
    } catch (err) {
      console.error("Failed to load donor tracking:", err);
    }
  };

  useEffect(() => {
    loadOrganizations(selectedCity, "");
  }, [selectedCity]);

  useEffect(() => {
    loadDonorTracking();
    const interval = setInterval(loadDonorTracking, 15000);
    return () => clearInterval(interval);
  }, [user?.email]);

  const openDonateModal = (org) => {
    setModalOrg(org);
    const eligible = myDonations.filter(d => ["Available", "Rejected"].includes(d.status));
    setSelectedDonationId(eligible[0]?._id || "");
  };

  const handleSendRequest = async () => {
    if (!modalOrg || !selectedDonationId) return;
    setSendingReq(true);
    setFeedbackMsg(null);
    try {
      const res = await sendDonationRequest({
        donationId: selectedDonationId,
        targetOrg: {
          source: modalOrg.isExternal ? "google_places" : modalOrg.source || "ngo",
          ngoId: modalOrg.ngoId || undefined,
          receiverId: modalOrg.receiverId || undefined,
          placeId: modalOrg.placeId || "",
          orgName: modalOrg.name,
          orgType: modalOrg.type,
          orgEmail: modalOrg.orgEmail || "",
          address: modalOrg.address || modalOrg.city,
          city: modalOrg.city || selectedCity,
          phone: modalOrg.phone || "",
          lat: modalOrg.lat,
          lng: modalOrg.lng,
          verified: Boolean(modalOrg.verified),
        },
      });
      if (res.success) {
        setFeedbackMsg({ type: "success", text: `✅ Donation request sent to ${modalOrg.name}! Track status below.` });
        setModalOrg(null);
        await loadDonorTracking();
        setActiveTab("status");
      } else {
        setFeedbackMsg({ type: "error", text: res.message || "Could not send request." });
      }
    } catch (err) {
      setFeedbackMsg({ type: "error", text: "Server error while sending request." });
    }
    setSendingReq(false);
  };

  const handleDonationAction = async (donationId, newStatus) => {
    try {
      const res = await updateDonationStatus(donationId, newStatus);
      if (res.success) {
        await loadDonorTracking();
      }
    } catch (err) {
      console.error("Status update error:", err);
    }
  };

  const handleCompleteRequest = async (requestId) => {
    try {
      const res = await completeDonationRequest(requestId);
      if (res.success) {
        await loadDonorTracking();
      }
    } catch (err) {
      console.error("Complete error:", err);
    }
  };

  const handleMarkNotificationsRead = async () => {
    await markAllNotificationsRead(user?.email);
    setUnreadCount(0);
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  // Filter logic
  const q = searchTerm.toLowerCase().trim();
  const matches = (o) => {
    if (typeFilter !== "all" && o.type !== typeFilter) return false;
    if (!q) return true;
    return (
      (o.name || "").toLowerCase().includes(q) ||
      (o.address || "").toLowerCase().includes(q) ||
      (o.city || "").toLowerCase().includes(q)
    );
  };

  const filteredNgos = verifiedNgos.filter(matches).sort((a, b) => a.distanceKm - b.distanceKm);
  const filteredExternal = externalOrgs.filter(matches).sort((a, b) => a.distanceKm - b.distanceKm);
  const eligibleDonations = myDonations.filter(d => ["Available", "Rejected"].includes(d.status));

  const renderOrgCard = (org) => {
    const ico = org.type === "ngo" ? "🏛️" : org.type === "temple" ? "🛕" : "🏥";
    return (
      <div
        key={org.id || org.placeId}
        style={{
          background: C.white,
          borderRadius: 18,
          padding: "20px",
          border: `1.5px solid ${org.verified ? `${C.purpleLight}66` : "#BBDEFB"}`,
          boxShadow: "0 6px 24px rgba(0,0,0,0.03)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 14,
        }}
      >
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 22 }}>{ico}</span>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16, color: C.dark }}>{org.name}</div>
                <div style={{ fontSize: 11, color: C.muted, textTransform: "uppercase", fontWeight: 700 }}>{org.type}</div>
              </div>
            </div>
            <span style={{
              fontSize: 10, fontWeight: 700, borderRadius: 20, padding: "3px 10px", flexShrink: 0,
              background: org.verified ? "#E8F5E9" : "#E3F2FD",
              color: org.verified ? "#2E7D32" : "#1565C0",
            }}>
              {org.verified ? "✅ Verified NGO" : "📍 Google Places"}
            </span>
          </div>

          <div style={{ fontSize: 13, color: C.mid, lineHeight: 1.5, marginBottom: 6 }}>
            📍 {org.address || org.city}
          </div>
          <div style={{ fontSize: 12, color: C.muted, display: "flex", flexWrap: "wrap", gap: 12 }}>
            <span>📏 <strong>{org.distanceKm} km</strong> away</span>
            <span>📞 {org.phone ? org.phone : "Contact not listed"}</span>
            {org.capacity && <span>👥 {org.capacity}/day</span>}
          </div>
        </div>

        <Btn
          onClick={() => openDonateModal(org)}
          style={{
            background: gradAccent,
            color: C.white,
            padding: "11px 18px",
            borderRadius: 12,
            fontSize: 13,
            width: "100%",
            boxShadow: `0 4px 16px ${C.pink}33`,
          }}
        >
          🍲 Donate to this Organization
        </Btn>
      </div>
    );
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;900&family=DM+Sans:wght@400;500;600;700&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
        html,body{font-family:'DM Sans',sans-serif;background:${C.bg};color:${C.dark};overflow-x:hidden}
        @keyframes spin{to{transform:rotate(360deg)}}
      `}</style>

      <Navbar navigate={navigate} user={user} onLogout={onLogout} scrolled={true} />

      <div style={{ minHeight: "100vh", paddingTop: 80, background: C.bg }}>
        {/* Header */}
        <div style={{ background: gradBanner, padding: "44px 40px 76px", textAlign: "center" }}>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: 3, color: "rgba(255,255,255,0.75)", textTransform: "uppercase" }}>
            Donor Portal · Sriperumbudur & Kanchipuram
          </span>
          <h1 style={{ fontFamily: "'Playfair Display',serif", fontSize: "clamp(26px,3.8vw,42px)", fontWeight: 700, color: C.white, marginTop: 8 }}>
            View NGOs, Temples & Hospitals
          </h1>
          <p style={{ color: "rgba(255,255,255,0.85)", marginTop: 10, fontSize: 15, maxWidth: 640, margin: "10px auto 0" }}>
            Discover verified NGOs and Google Places organizations in Sriperumbudur & Kanchipuram, send donation requests, and track acceptance status.
          </p>
        </div>

        <div style={{ maxWidth: 1120, margin: "-44px auto 80px", padding: "0 24px" }}>
          {/* Top Tabs & Quick Add Button */}
          <div style={{
            background: C.white, borderRadius: 18, padding: "16px 22px", marginBottom: 22,
            boxShadow: `0 10px 36px ${C.purple}12`, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12,
          }}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                onClick={() => setActiveTab("orgs")}
                style={{
                  padding: "10px 20px", borderRadius: 30, fontSize: 14, fontWeight: 700, cursor: "pointer",
                  border: "none",
                  background: activeTab === "orgs" ? gradAccent : C.purplePale,
                  color: activeTab === "orgs" ? C.white : C.purple,
                }}
              >
                🏛️ Nearby Organizations
              </button>
              <button
                onClick={() => setActiveTab("status")}
                style={{
                  padding: "10px 20px", borderRadius: 30, fontSize: 14, fontWeight: 700, cursor: "pointer",
                  border: "none",
                  background: activeTab === "status" ? gradAccent : C.purplePale,
                  color: activeTab === "status" ? C.white : C.purple,
                }}
              >
                📋 My Donations & Request Status ({myDonations.length})
                {unreadCount > 0 && (
                  <span style={{ marginLeft: 8, background: C.pink, color: C.white, borderRadius: 20, padding: "2px 8px", fontSize: 11 }}>
                    {unreadCount} new
                  </span>
                )}
              </button>
            </div>

            <Btn
              onClick={() => navigate("/donor-register")}
              style={{ background: gradAccent, color: C.white, padding: "10px 22px", borderRadius: 50, fontSize: 13 }}
            >
              + Add Food Donation
            </Btn>
          </div>

          {feedbackMsg && (
            <div style={{
              marginBottom: 18, padding: "14px 18px", borderRadius: 14, fontSize: 13, fontWeight: 600,
              background: feedbackMsg.type === "success" ? "#E8F5E9" : "#FFEBEE",
              color: feedbackMsg.type === "success" ? "#2E7D32" : "#C62828",
              border: `1px solid ${feedbackMsg.type === "success" ? "#A5D6A7" : "#EF9A9A"}`,
            }}>
              {feedbackMsg.text}
            </div>
          )}

          {/* ── TAB 1: NEARBY ORGANIZATIONS ── */}
          {activeTab === "orgs" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              {/* Search & Area Filter Bar */}
              <div style={{
                background: C.white, borderRadius: 18, padding: "20px",
                boxShadow: "0 6px 24px rgba(0,0,0,0.03)", display: "flex", flexDirection: "column", gap: 14,
              }}>
                <div style={{ display: "grid", gridTemplateColumns: "180px 1fr 1fr auto", gap: 10 }}>
                  <select
                    value={selectedCity}
                    onChange={e => setSelectedCity(e.target.value)}
                    style={{ padding: "10px 12px", borderRadius: 12, border: `1.5px solid ${C.purpleLight}66`, fontSize: 14, background: C.white, color: C.dark }}
                  >
                    <option value="Kanchipuram">Kanchipuram</option>
                    <option value="Sriperumbudur">Sriperumbudur</option>
                  </select>

                  <input
                    type="text"
                    value={addressSearch}
                    onChange={e => setAddressSearch(e.target.value)}
                    placeholder={`Enter street/area inside ${selectedCity} (optional)...`}
                    style={{ padding: "10px 14px", borderRadius: 12, border: `1.5px solid ${C.purpleLight}66`, fontSize: 14 }}
                  />

                  <input
                    type="text"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    placeholder="Filter results by name or address..."
                    style={{ padding: "10px 14px", borderRadius: 12, border: `1.5px solid ${C.purpleLight}66`, fontSize: 14 }}
                  />

                  <Btn
                    onClick={() => loadOrganizations(selectedCity, addressSearch)}
                    style={{ background: gradAccent, color: C.white, padding: "10px 20px", borderRadius: 12, fontSize: 13 }}
                  >
                    Search
                  </Btn>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={{ fontSize: 12, color: C.muted, fontWeight: 600 }}>Filter type:</span>
                  {[
                    { id: "all", label: "All Organizations" },
                    { id: "ngo", label: "🏛️ Verified NGOs" },
                    { id: "temple", label: "🛕 Temples" },
                    { id: "hospital", label: "🏥 Hospitals" },
                  ].map(t => (
                    <button
                      key={t.id}
                      onClick={() => setTypeFilter(t.id)}
                      style={{
                        padding: "6px 14px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer",
                        border: `1px solid ${typeFilter === t.id ? "transparent" : `${C.purpleLight}55`}`,
                        background: typeFilter === t.id ? gradAccent : C.offWhite,
                        color: typeFilter === t.id ? C.white : C.mid,
                      }}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {areaError && (
                  <div style={{ background: "#FFEBEE", color: "#C62828", padding: "10px 14px", borderRadius: 10, fontSize: 13, fontWeight: 600 }}>
                    ⚠️ {areaError}
                  </div>
                )}
              </div>

              {loadingOrgs ? (
                <div style={{ textAlign: "center", padding: "60px 0", background: C.white, borderRadius: 20 }}>
                  <div style={{ width: 42, height: 42, margin: "0 auto 14px", borderRadius: "50%", border: `3px solid ${C.purpleLight}`, borderTopColor: C.pink, animation: "spin 1s linear infinite" }} />
                  <div style={{ fontSize: 15, fontWeight: 600, color: C.purple }}>Discovering organizations in {selectedCity}…</div>
                </div>
              ) : (
                <>
                  {/* Section 1: Registered & Verified NGOs */}
                  {(typeFilter === "all" || typeFilter === "ngo") && (
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                        <h2 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: C.dark }}>
                          ✅ Registered & Verified NGOs ({filteredNgos.length})
                        </h2>
                        <span style={{ fontSize: 12, color: C.purple, fontWeight: 600 }}>Verified on FoodShare Database</span>
                      </div>
                      {filteredNgos.length === 0 ? (
                        <div style={{ background: C.white, borderRadius: 16, padding: "24px", color: C.muted, fontSize: 14 }}>
                          No verified NGOs found matching your search in {selectedCity}.
                        </div>
                      ) : (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
                          {filteredNgos.map(renderOrgCard)}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Section 2: Externally Discovered Temples & Hospitals */}
                  {(typeFilter === "all" || typeFilter === "temple" || typeFilter === "hospital") && (
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                        <h2 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: C.dark }}>
                          📍 Nearby Temples & Hospitals ({filteredExternal.length})
                        </h2>
                        <span style={{ fontSize: 12, color: "#1565C0", fontWeight: 600 }}>Discovered via Google Maps Places API</span>
                      </div>
                      {placesNotice && (
                        <div style={{ background: "#FFF8E1", border: "1px solid #FFE082", borderRadius: 12, padding: "12px 16px", fontSize: 13, color: "#E65100", marginBottom: 12 }}>
                          ℹ️ {placesNotice}
                        </div>
                      )}
                      {filteredExternal.length === 0 ? (
                        <div style={{ background: C.white, borderRadius: 16, padding: "24px", color: C.muted, fontSize: 14 }}>
                          No external temples or hospitals discovered in {selectedCity}.
                        </div>
                      ) : (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
                          {filteredExternal.map(renderOrgCard)}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── TAB 2: DONOR NOTIFICATIONS, DONATIONS & REQUEST STATUS ── */}
          {activeTab === "status" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
              {/* Notifications Panel */}
              <div style={{ background: C.white, borderRadius: 20, padding: "22px 26px", boxShadow: "0 6px 24px rgba(0,0,0,0.03)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <h3 style={{ fontFamily: "'Playfair Display',serif", fontSize: 19, fontWeight: 700, color: C.dark }}>
                    🔔 Updates & Notifications ({notifications.length})
                  </h3>
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkNotificationsRead}
                      style={{ background: C.purplePale, color: C.purple, border: "none", padding: "6px 14px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <div style={{ fontSize: 13, color: C.muted }}>No notifications yet. Send a donation request to get live acceptance updates!</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 220, overflowY: "auto" }}>
                    {notifications.map(n => (
                      <div key={n._id} style={{
                        padding: "10px 14px", borderRadius: 12,
                        background: n.read ? C.offWhite : C.purplePale,
                        border: `1px solid ${n.read ? `${C.purpleLight}22` : C.purpleLight}`,
                        fontSize: 13,
                      }}>
                        <div style={{ fontWeight: 700, color: C.dark }}>{n.title}</div>
                        <div style={{ color: C.mid, marginTop: 2 }}>{n.message}</div>
                        <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>{new Date(n.createdAt).toLocaleString("en-IN")}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* My Food Donations & Status Tracker */}
              <div style={{ background: C.white, borderRadius: 20, padding: "24px 26px", boxShadow: "0 6px 24px rgba(0,0,0,0.03)" }}>
                <h3 style={{ fontFamily: "'Playfair Display',serif", fontSize: 20, fontWeight: 700, color: C.dark, marginBottom: 16 }}>
                  🍱 My Food Donations & Workflow Status
                </h3>

                {myDonations.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "32px 0", color: C.muted }}>
                    <div style={{ fontSize: 38, marginBottom: 8 }}>🍲</div>
                    <div style={{ marginBottom: 14 }}>You haven't added any food donations yet.</div>
                    <Btn onClick={() => navigate("/donor-register")} style={{ background: gradAccent, color: C.white, padding: "11px 24px", borderRadius: 50, fontSize: 14 }}>
                      + Add Your First Food Donation
                    </Btn>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    {myDonations.map(d => {
                      const st = STATUS_STYLE[d.status] || STATUS_STYLE.Available;
                      const reqs = d.requests || [];
                      const acceptedReq = reqs.find(r => r.status === "Accepted");

                      return (
                        <div key={d._id} style={{ background: C.offWhite, borderRadius: 16, padding: "18px 20px", border: `1.5px solid ${st.border}` }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 16, color: C.dark }}>
                                🍱 {d.foodName} — {d.quantity} {d.unit} ({d.foodType === "veg" ? "Veg" : "Non-veg"})
                              </div>
                              <div style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>
                                📍 {d.pickupAddress} ({d.city}) · {new Date(d.createdAt).toLocaleString("en-IN")}
                              </div>
                            </div>
                            <span style={{ background: st.bg, color: st.color, border: `1px solid ${st.border}`, padding: "5px 14px", borderRadius: 20, fontSize: 12, fontWeight: 700 }}>
                              {st.icon} {d.status}
                            </span>
                          </div>

                          {d.acceptedBy?.orgName && (
                            <div style={{ background: "#E8F5E9", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#2E7D32", fontWeight: 600, marginBottom: 10 }}>
                              ✅ Accepted by <strong>{d.acceptedBy.orgName}</strong>
                            </div>
                          )}

                          {reqs.length > 0 && (
                            <div style={{ marginTop: 8, marginBottom: 12 }}>
                              <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, marginBottom: 6 }}>SENT REQUESTS ({reqs.length}):</div>
                              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                {reqs.map(r => {
                                  const rst = STATUS_STYLE[r.status] || STATUS_STYLE.Pending;
                                  return (
                                    <div key={r._id} style={{ background: C.white, borderRadius: 10, padding: "8px 12px", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, border: `1px solid ${C.purpleLight}22` }}>
                                      <div>
                                        <strong>{r.targetOrg?.orgName}</strong> ({r.targetOrg?.orgType}) · {r.distanceKm} km
                                        {r.responseNote && <span style={{ color: C.muted }}> — "{r.responseNote}"</span>}
                                      </div>
                                      <span style={{ background: rst.bg, color: rst.color, padding: "2px 10px", borderRadius: 20, fontWeight: 700, fontSize: 11 }}>
                                        {rst.icon} {r.status}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Donor Workflow Actions */}
                          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                            {["Available", "Rejected"].includes(d.status) && (
                              <Btn
                                onClick={() => setActiveTab("orgs")}
                                style={{ background: gradAccent, color: C.white, padding: "8px 16px", borderRadius: 10, fontSize: 12 }}
                              >
                                Send Request to an Organization →
                              </Btn>
                            )}
                            {d.status === "Rejected" && (
                              <Btn
                                onClick={() => handleDonationAction(d._id, "Available")}
                                style={{ background: C.purplePale, color: C.purple, padding: "8px 16px", borderRadius: 10, fontSize: 12 }}
                              >
                                Make Available Again
                              </Btn>
                            )}
                            {d.status === "Accepted" && (
                              <Btn
                                onClick={() => acceptedReq ? handleCompleteRequest(acceptedReq._id) : handleDonationAction(d._id, "Completed")}
                                style={{ background: "#4A148C", color: C.white, padding: "8px 16px", borderRadius: 10, fontSize: 12 }}
                              >
                                🎉 Mark Handover Completed
                              </Btn>
                            )}
                            {["Available", "Pending"].includes(d.status) && (
                              <Btn
                                onClick={() => handleDonationAction(d._id, "Cancelled")}
                                style={{ background: "#FFEBEE", color: "#C62828", padding: "8px 16px", borderRadius: 10, fontSize: 12 }}
                              >
                                ✕ Cancel Donation
                              </Btn>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── MODAL: Select Available Food Donation & Send Request ── */}
      {modalOrg && (
        <div style={{
          position: "fixed", inset: 0, zIndex: 500, background: "rgba(26,10,46,0.6)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
        }}>
          <div style={{ background: C.white, borderRadius: 24, padding: "30px", maxWidth: 480, width: "100%", boxShadow: "0 24px 64px rgba(0,0,0,0.3)" }}>
            <h3 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: C.dark, marginBottom: 6 }}>
              Donate to {modalOrg.name}
            </h3>
            <p style={{ fontSize: 13, color: C.muted, marginBottom: 18 }}>
              📍 {modalOrg.address || modalOrg.city} · {modalOrg.distanceKm} km away
            </p>

            {eligibleDonations.length === 0 ? (
              <div style={{ background: C.purplePale, borderRadius: 14, padding: "18px", textAlign: "center", marginBottom: 18 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: C.dark, marginBottom: 6 }}>
                  No Available food donations found
                </div>
                <div style={{ fontSize: 12, color: C.muted, marginBottom: 14 }}>
                  Add a food donation first (or save one as Available) to send a request to this organization.
                </div>
                <Btn
                  onClick={() => { setModalOrg(null); navigate("/donor-register"); }}
                  style={{ background: gradAccent, color: C.white, padding: "10px 20px", borderRadius: 50, fontSize: 13 }}
                >
                  + Add Food Donation Now
                </Btn>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: C.mid }}>Select an available food donation:</label>
                {eligibleDonations.map(d => (
                  <div
                    key={d._id}
                    onClick={() => setSelectedDonationId(d._id)}
                    style={{
                      padding: "12px 14px", borderRadius: 12, cursor: "pointer",
                      background: selectedDonationId === d._id ? C.purplePale : C.offWhite,
                      border: `2px solid ${selectedDonationId === d._id ? C.purple : `${C.purpleLight}44`}`,
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 14, color: C.dark }}>
                      🍱 {d.foodName} ({d.quantity} {d.unit})
                    </div>
                    <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
                      📍 {d.pickupAddress} · Status: {d.status}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <Btn
                onClick={() => setModalOrg(null)}
                style={{ background: C.purplePale, color: C.purple, padding: "11px 20px", borderRadius: 12, fontSize: 13 }}
              >
                Close
              </Btn>
              {eligibleDonations.length > 0 && (
                <Btn
                  disabled={!selectedDonationId || sendingReq}
                  onClick={handleSendRequest}
                  style={{ background: gradAccent, color: C.white, padding: "11px 22px", borderRadius: 12, fontSize: 13 }}
                >
                  {sendingReq ? "Sending…" : "🚀 Send Donation Request"}
                </Btn>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
