import { useState, useEffect } from "react";
import { C, gradAccent, gradBanner, Btn, Navbar } from "../shared";
import { store } from "../store";
import {
  fetchNgoDonationsAndRequests,
  respondToDonationRequest,
  acceptAvailableDonation,
  rejectAvailableDonation,
  completeDonationRequest,
  fetchNotifications,
  markAllNotificationsRead,
  postNeed,
  submitFoodRequirement,
  fetchNgoRequirements,
  fetchMyNgoProfile,
} from "../api";

const STATUS_STYLE = {
  Pending:   { bg: "#FFF8E1", color: "#E65100", border: "#FFE082", icon: "⏳" },
  Accepted:  { bg: "#E8F5E9", color: "#2E7D32", border: "#A5D6A7", icon: "✅" },
  Rejected:  { bg: "#FFEBEE", color: "#C62828", border: "#EF9A9A", icon: "❌" },
  Completed: { bg: "#EDE7F6", color: "#4A148C", border: "#D1C4E9", icon: "🎉" },
  Cancelled: { bg: "#F5F5F5", color: "#616161", border: "#E0E0E0", icon: "🚫" },
};

export default function NGOViewDonations({ navigate, user, onLogout }) {
  const [activeTab, setActiveTab]       = useState("requests"); // requests | available | requirements
  const [statusFilter, setStatusFilter] = useState("all");
  const [requests, setRequests]         = useState([]);
  const [availableDonations, setAvailableDonations] = useState([]);
  const [ngoInfo, setNgoInfo]           = useState(null);
  const [ngoProfile, setNgoProfile]     = useState(null);
  const [requirements, setRequirements] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount]   = useState(0);
  const [loading, setLoading]           = useState(true);
  const [actionId, setActionId]         = useState(null);
  const [notesMap, setNotesMap]         = useState({});
  const [bannerMsg, setBannerMsg]       = useState(null);

  // Food requirement form
  const [reqQuantity, setReqQuantity]   = useState("");
  const [reqUnit, setReqUnit]           = useState("kg");
  const [reqPeople, setReqPeople]       = useState("");
  const [reqAddress, setReqAddress]     = useState("");
  const [reqCity, setReqCity]           = useState(user?.city || "Kanchipuram");
  const [reqDetails, setReqDetails]     = useState("");
  const [reqLat, setReqLat]             = useState(null);
  const [reqLng, setReqLng]             = useState(null);
  const [postingReq, setPostingReq]     = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [ngoRes, notifRes, profileRes, reqRes] = await Promise.all([
        fetchNgoDonationsAndRequests({
          email: user?.email,
          orgName: user?.orgName || user?.name,
          role: user?.role,
        }),
        fetchNotifications(user?.email),
        fetchMyNgoProfile().catch(() => null),
        fetchNgoRequirements().catch(() => null),
      ]);
      if (ngoRes.success) {
        setRequests(ngoRes.requests || []);
        setAvailableDonations(ngoRes.availableDonations || []);
        if (ngoRes.ngoInfo) setNgoInfo(ngoRes.ngoInfo);
      }
      if (profileRes?.success && profileRes.ngo) setNgoProfile(profileRes.ngo);
      if (reqRes?.success) setRequirements(reqRes.requirements || []);
      if (notifRes.success) {
        setNotifications(notifRes.notifications || []);
        setUnreadCount(notifRes.unreadCount || 0);
      }
    } catch (err) {
      console.error("Failed to fetch NGO donations:", err);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 15000);
    return () => clearInterval(interval);
  }, [user?.email]);

  const handleRespond = async (requestId, action) => {
    setActionId(requestId);
    setBannerMsg(null);
    try {
      const res = await respondToDonationRequest(requestId, {
        action,
        responseNote: notesMap[requestId] || "",
      });
      if (res.success) {
        setBannerMsg({
          type: "success",
          text: action === "accept"
            ? "✅ Donation accepted! Donor has been notified and other pending claims closed."
            : "❌ Donation request rejected. Donor has been notified.",
        });
        await loadData();
      } else {
        setBannerMsg({ type: "error", text: res.message || "Could not process action." });
        await loadData();
      }
    } catch (err) {
      setBannerMsg({ type: "error", text: "Server error while updating request." });
    }
    setActionId(null);
  };

  const handleAcceptAvailable = async (donationId) => {
    setActionId(donationId);
    setBannerMsg(null);
    try {
      const res = await acceptAvailableDonation(donationId, {
        ngoEmail: user?.email,
        orgName: user?.orgName || user?.name,
      });
      if (res.success) {
        setBannerMsg({
          type: "success",
          text: "✅ Available donation accepted! It has been removed from other organizations' lists and donor notified.",
        });
        await loadData();
        setActiveTab("requests");
      } else {
        setBannerMsg({ type: "error", text: res.message || "Already claimed by another organization." });
        await loadData();
      }
    } catch (err) {
      setBannerMsg({ type: "error", text: "Server error while accepting donation." });
    }
    setActionId(null);
  };

  const handleMarkCompleted = async (requestId) => {
    setActionId(requestId);
    setBannerMsg(null);
    try {
      const res = await completeDonationRequest(requestId);
      if (res.success) {
        setBannerMsg({ type: "success", text: "🎉 Handover marked Completed! Donor notified." });
        await loadData();
      } else {
        setBannerMsg({ type: "error", text: res.message || "Could not mark completed." });
      }
    } catch (err) {
      setBannerMsg({ type: "error", text: "Server error." });
    }
    setActionId(null);
  };

  const handleRejectAvailable = async (donationId) => {
    setActionId(donationId);
    setBannerMsg(null);
    try {
      const res = await rejectAvailableDonation(donationId, {
        ngoEmail: user?.email,
        orgName: user?.orgName || user?.name,
        responseNote: "Not needed by this organization.",
      });
      setBannerMsg(res.success
        ? { type: "success", text: "Donation declined. Donor notified; it remains available for other NGOs." }
        : { type: "error", text: res.message || "Could not reject donation." });
      await loadData();
    } catch (err) {
      setBannerMsg({ type: "error", text: "Server error while rejecting donation." });
    }
    setActionId(null);
  };

  const handleSubmitRequirement = async (e) => {
    e.preventDefault();
    setPostingReq(true);
    setBannerMsg(null);
    try {
      const res = await submitFoodRequirement({
        foodName: "Mixed / As per donor offers",
        requiredQuantity: Number(reqQuantity),
        unit: reqUnit,
        peopleCount: Number(reqPeople),
        pickupAddress: reqAddress,
        city: reqCity,
        lat: reqLat ?? ngoProfile?.lat,
        lng: reqLng ?? ngoProfile?.lng,
        details: reqDetails,
        active: true,
      });
      if (res.success) {
        setBannerMsg({ type: "success", text: "Food requirement saved for smart matching." });
        setReqQuantity(""); setReqPeople(""); setReqAddress(""); setReqDetails("");
        await loadData();
      } else {
        setBannerMsg({ type: "error", text: res.message || "Could not save requirement." });
      }
    } catch (err) {
      setBannerMsg({ type: "error", text: "Server error while saving requirement." });
    }
    setPostingReq(false);
  };

  const handleMarkNotificationsRead = async () => {
    await markAllNotificationsRead(user?.email);
    setUnreadCount(0);
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  const filteredRequests = requests.filter(r =>
    statusFilter === "all" ? true : r.status === statusFilter
  );

  const pendingCount = requests.filter(r => r.status === "Pending").length;
  const acceptedCount = requests.filter(r => r.status === "Accepted").length;
  const canAccept = user?.role === "admin" || Boolean(ngoInfo?.verified || ngoProfile?.verified);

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
            NGO Donations Portal · Sriperumbudur & Kanchipuram
          </span>
          <h1 style={{ fontFamily: "'Playfair Display',serif", fontSize: "clamp(26px,3.8vw,42px)", fontWeight: 700, color: C.white, marginTop: 8 }}>
            {ngoInfo?.orgName || user?.orgName || user?.name || "NGO"} — View Donations
          </h1>
          <p style={{ color: "rgba(255,255,255,0.85)", marginTop: 10, fontSize: 15, maxWidth: 640, margin: "10px auto 0" }}>
            Review donation requests sent by donors, accept or reject food offers, and track food handover completion.
          </p>
        </div>

        <div style={{ maxWidth: 1100, margin: "-44px auto 80px", padding: "0 24px" }}>
          {/* Metrics */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 14, marginBottom: 22 }}>
            {[
              { label: "Pending Requests", val: pendingCount, icon: "⏳", color: "#E65100", bg: "#FFF8E1" },
              { label: "Accepted Active", val: acceptedCount, icon: "✅", color: "#2E7D32", bg: "#E8F5E9" },
              { label: "Available Nearby", val: availableDonations.length, icon: "🍱", color: C.purple, bg: C.purplePale },
              { label: "Service City", val: ngoInfo?.city || user?.city || "Kanchipuram", icon: "📍", color: "#1565C0", bg: "#E3F2FD" },
            ].map(m => (
              <div key={m.label} style={{
                background: C.white, borderRadius: 16, padding: "18px 20px",
                boxShadow: "0 4px 18px rgba(0,0,0,0.03)", display: "flex", alignItems: "center", gap: 14,
              }}>
                <div style={{ width: 42, height: 42, borderRadius: 12, background: m.bg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>
                  {m.icon}
                </div>
                <div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: m.color }}>{m.val}</div>
                  <div style={{ fontSize: 12, color: C.muted }}>{m.label}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Navigation Tabs */}
          <div style={{
            background: C.white, borderRadius: 18, padding: "16px 22px", marginBottom: 22,
            boxShadow: `0 8px 32px ${C.purple}10`, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12,
          }}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                onClick={() => setActiveTab("requests")}
                style={{
                  padding: "10px 18px", borderRadius: 30, fontSize: 13, fontWeight: 700, cursor: "pointer", border: "none",
                  background: activeTab === "requests" ? gradAccent : C.purplePale,
                  color: activeTab === "requests" ? C.white : C.purple,
                }}
              >
                📥 Donation Requests ({requests.length})
              </button>
              <button
                onClick={() => setActiveTab("available")}
                style={{
                  padding: "10px 18px", borderRadius: 30, fontSize: 13, fontWeight: 700, cursor: "pointer", border: "none",
                  background: activeTab === "available" ? gradAccent : C.purplePale,
                  color: activeTab === "available" ? C.white : C.purple,
                }}
              >
                🍱 Available Pool ({availableDonations.length})
              </button>
              <button
                onClick={() => setActiveTab("requirements")}
                style={{
                  padding: "10px 18px", borderRadius: 30, fontSize: 13, fontWeight: 700, cursor: "pointer", border: "none",
                  background: activeTab === "requirements" ? gradAccent : C.purplePale,
                  color: activeTab === "requirements" ? C.white : C.purple,
                }}
              >
                📋 Food Requirements
              </button>
            </div>

            {unreadCount > 0 && (
              <button
                onClick={handleMarkNotificationsRead}
                style={{ background: C.pinkPale, color: C.pinkDark, border: `1px solid ${C.pinkLight}`, padding: "7px 14px", borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
              >
                🔔 {unreadCount} New Alerts (Mark read)
              </button>
            )}
          </div>

          {bannerMsg && (
            <div style={{
              marginBottom: 18, padding: "14px 18px", borderRadius: 14, fontSize: 13, fontWeight: 600,
              background: bannerMsg.type === "success" ? "#E8F5E9" : "#FFEBEE",
              color: bannerMsg.type === "success" ? "#2E7D32" : "#C62828",
              border: `1px solid ${bannerMsg.type === "success" ? "#A5D6A7" : "#EF9A9A"}`,
            }}>
              {bannerMsg.text}
            </div>
          )}

          {!canAccept && (
            <div style={{ marginBottom: 18, padding: "14px 18px", borderRadius: 14, background: "#FFF8E1", border: "1px solid #FFE082", color: "#E65100", fontSize: 13, fontWeight: 600 }}>
              ⏳ Your NGO verification is pending. You can view requests, but only verified NGOs can accept donations.
            </div>
          )}

          {/* ── TAB 1: DONATION REQUESTS SENT TO THIS NGO ── */}
          {activeTab === "requests" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {["all", "Pending", "Accepted", "Completed", "Rejected", "Cancelled"].map(st => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    style={{
                      padding: "7px 15px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer",
                      border: `1px solid ${statusFilter === st ? "transparent" : `${C.purpleLight}55`}`,
                      background: statusFilter === st ? gradAccent : C.white,
                      color: statusFilter === st ? C.white : C.mid,
                    }}
                  >
                    {st === "all" ? "All Requests" : st}
                  </button>
                ))}
              </div>

              {loading ? (
                <div style={{ textAlign: "center", padding: "50px 0", background: C.white, borderRadius: 20 }}>
                  <div style={{ width: 40, height: 40, margin: "0 auto 12px", borderRadius: "50%", border: `3px solid ${C.purpleLight}`, borderTopColor: C.pink, animation: "spin 1s linear infinite" }} />
                  <div style={{ color: C.purple, fontWeight: 600 }}>Loading donation requests…</div>
                </div>
              ) : filteredRequests.length === 0 ? (
                <div style={{ textAlign: "center", padding: "50px 20px", background: C.white, borderRadius: 20, color: C.muted }}>
                  <div style={{ fontSize: 42, marginBottom: 10 }}>📭</div>
                  <div style={{ fontWeight: 700, fontSize: 16, color: C.dark, marginBottom: 6 }}>No donation requests found</div>
                  <div style={{ fontSize: 13 }}>Check the "Available Pool" tab to see open food donations in Sriperumbudur & Kanchipuram.</div>
                </div>
              ) : (
                filteredRequests.map(req => {
                  const st = STATUS_STYLE[req.status] || STATUS_STYLE.Pending;
                  return (
                    <div key={req._id} style={{
                      background: C.white, borderRadius: 20, padding: "22px 24px",
                      border: `1.5px solid ${st.border}`, boxShadow: "0 6px 24px rgba(0,0,0,0.03)",
                    }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 14 }}>
                        <div>
                          <div style={{ fontSize: 18, fontWeight: 700, color: C.dark, fontFamily: "'Playfair Display',serif" }}>
                            🍱 {req.foodName} — {req.quantity} {req.unit}
                          </div>
                          <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>
                            Sent to <strong>{req.targetOrg?.orgName}</strong> · {new Date(req.createdAt).toLocaleString("en-IN")}
                          </div>
                        </div>
                        <span style={{ background: st.bg, color: st.color, border: `1px solid ${st.border}`, padding: "6px 14px", borderRadius: 30, fontSize: 12, fontWeight: 700 }}>
                          {st.icon} {req.status}
                        </span>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12, marginBottom: 16 }}>
                        <div style={{ background: C.offWhite, borderRadius: 12, padding: "12px 14px" }}>
                          <div style={{ fontSize: 11, color: C.muted, fontWeight: 600 }}>DONOR DETAILS</div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: C.dark, marginTop: 2 }}>{req.donorName}</div>
                          <div style={{ fontSize: 12, color: C.mid }}>📞 {req.donorPhone}</div>
                          <div style={{ fontSize: 11, color: C.muted }}>{req.donorEmail}</div>
                        </div>
                        <div style={{ background: C.offWhite, borderRadius: 12, padding: "12px 14px" }}>
                          <div style={{ fontSize: 11, color: C.muted, fontWeight: 600 }}>PICKUP LOCATION</div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: C.dark, marginTop: 2 }}>{req.city}</div>
                          <div style={{ fontSize: 12, color: C.mid }}>{req.pickupAddress}</div>
                        </div>
                        <div style={{ background: C.purplePale, borderRadius: 12, padding: "12px 14px" }}>
                          <div style={{ fontSize: 11, color: C.purple, fontWeight: 600 }}>DISTANCE & TYPE</div>
                          <div style={{ fontSize: 18, fontWeight: 700, color: C.purple, marginTop: 2 }}>{req.distanceKm} km</div>
                          <div style={{ fontSize: 12, color: C.mid }}>{req.foodType === "veg" ? "🌿 Vegetarian" : "🍗 Includes Non-veg"}</div>
                        </div>
                      </div>

                      {req.status === "Pending" && canAccept && (
                        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", paddingTop: 12, borderTop: `1px solid ${C.purpleLight}22` }}>
                          <input
                            type="text"
                            placeholder="Optional message to donor (e.g. Pickup van arriving in 30 mins)..."
                            value={notesMap[req._id] || ""}
                            onChange={e => setNotesMap({ ...notesMap, [req._id]: e.target.value })}
                            style={{ flex: "1 1 260px", padding: "10px 14px", borderRadius: 10, border: `1.5px solid ${C.purpleLight}66`, fontSize: 13 }}
                          />
                          <Btn
                            disabled={actionId === req._id}
                            onClick={() => handleRespond(req._id, "accept")}
                            style={{ background: "#2E7D32", color: C.white, padding: "10px 22px", borderRadius: 10, fontSize: 13 }}
                          >
                            ✓ Accept Donation
                          </Btn>
                          <Btn
                            disabled={actionId === req._id}
                            onClick={() => handleRespond(req._id, "reject")}
                            style={{ background: "#C62828", color: C.white, padding: "10px 22px", borderRadius: 10, fontSize: 13 }}
                          >
                            ✕ Reject
                          </Btn>
                        </div>
                      )}

                      {req.status === "Accepted" && (
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, paddingTop: 12, borderTop: `1px solid ${C.purpleLight}22` }}>
                          <span style={{ fontSize: 13, color: "#2E7D32", fontWeight: 600 }}>
                            ✅ Exclusively accepted by your organization. Coordinate pickup with {req.donorPhone}.
                          </span>
                          <Btn
                            disabled={actionId === req._id}
                            onClick={() => handleMarkCompleted(req._id)}
                            style={{ background: "#4A148C", color: C.white, padding: "10px 20px", borderRadius: 10, fontSize: 13 }}
                          >
                            🎉 Mark Handover Completed
                          </Btn>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ── TAB 2: AVAILABLE DONATIONS POOL ── */}
          {activeTab === "available" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {availableDonations.length === 0 ? (
                <div style={{ textAlign: "center", padding: "50px 20px", background: C.white, borderRadius: 20, color: C.muted }}>
                  <div style={{ fontSize: 42, marginBottom: 10 }}>🍱</div>
                  <div>No unclaimed Available donations right now in Sriperumbudur & Kanchipuram.</div>
                </div>
              ) : (
                availableDonations.map(d => (
                  <div key={d._id} style={{
                    background: C.white, borderRadius: 20, padding: "22px 24px",
                    border: `1.5px solid ${C.purpleLight}44`, boxShadow: "0 6px 24px rgba(0,0,0,0.03)",
                    display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16,
                  }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                        <span style={{ fontSize: 18, fontWeight: 700, color: C.dark }}>
                          🍱 {d.foodName} — {d.quantity} {d.unit}
                        </span>
                        <span style={{ background: "#E3F2FD", color: "#1565C0", padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
                          Available
                        </span>
                      </div>
                      <div style={{ fontSize: 13, color: C.mid, marginBottom: 4 }}>
                        👤 <strong>{d.donorName}</strong> · 📞 {d.donorPhone}
                      </div>
                      <div style={{ fontSize: 12, color: C.muted }}>
                        📍 {d.pickupAddress} ({d.city}) · 📏 <strong>{d.distanceKm} km</strong> away · {d.foodType === "veg" ? "🌿 Veg" : "🍗 Non-veg"}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                      <Btn
                        disabled={!canAccept || actionId === d._id}
                        onClick={() => handleAcceptAvailable(d._id)}
                        style={{ background: gradAccent, color: C.white, padding: "12px 24px", borderRadius: 12, fontSize: 14 }}
                      >
                        {actionId === d._id ? "Working…" : "✓ Accept Donation"}
                      </Btn>
                      <Btn
                        disabled={!canAccept || actionId === d._id}
                        onClick={() => handleRejectAvailable(d._id)}
                        style={{ background: "#C62828", color: C.white, padding: "12px 20px", borderRadius: 12, fontSize: 13 }}
                      >
                        ✕ Reject
                      </Btn>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ── TAB 3: FOOD REQUIREMENTS ── */}
          {activeTab === "requirements" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div style={{ background: C.white, borderRadius: 22, padding: "26px 30px", boxShadow: "0 6px 24px rgba(0,0,0,0.03)" }}>
                <h3 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: C.dark, marginBottom: 6 }}>
                  📋 NGO Profile & Verification
                </h3>
                <div style={{ fontSize: 13, color: C.mid, marginBottom: 14 }}>
                  {ngoProfile?.orgName || user?.orgName || user?.name} · {ngoProfile?.city || user?.city} ·{" "}
                  <strong style={{ color: canAccept ? "#2E7D32" : "#E65100" }}>
                    {canAccept ? "Verified" : "Verification Pending"}
                  </strong>
                </div>
                {ngoProfile?.pickupAddress && <div style={{ fontSize: 12, color: C.muted }}>📍 {ngoProfile.pickupAddress}</div>}
              </div>

              <div style={{ background: C.white, borderRadius: 22, padding: "30px 34px", boxShadow: "0 6px 24px rgba(0,0,0,0.03)" }}>
                <h3 style={{ fontFamily: "'Playfair Display',serif", fontSize: 22, fontWeight: 700, color: C.dark, marginBottom: 8 }}>
                  🍲 Submit Food Requirement
                </h3>
                <p style={{ fontSize: 13, color: C.muted, marginBottom: 20 }}>
                  These requirements are saved in MongoDB and used by the smart matching system for donor offers.
                </p>

                <form onSubmit={handleSubmitRequirement} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                  <div>
                    <label style={{ fontSize: 13, fontWeight: 600, color: C.mid, display: "block", marginBottom: 6 }}>Required Quantity *</label>
                    <input type="number" min="0" step="any" value={reqQuantity} onChange={e => setReqQuantity(e.target.value)} required style={{ width: "100%", padding: "12px 16px", borderRadius: 12, border: `1.5px solid ${C.purpleLight}66`, fontSize: 14 }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 13, fontWeight: 600, color: C.mid, display: "block", marginBottom: 6 }}>Quantity Unit *</label>
                    <select value={reqUnit} onChange={e => setReqUnit(e.target.value)} style={{ width: "100%", padding: "12px 16px", borderRadius: 12, border: `1.5px solid ${C.purpleLight}66`, fontSize: 14, background: C.white }}>
                      {["kg", "Packets", "Plates", "Boxes"].map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 13, fontWeight: 600, color: C.mid, display: "block", marginBottom: 6 }}>People in Need *</label>
                    <input type="number" min="1" value={reqPeople} onChange={e => setReqPeople(e.target.value)} required style={{ width: "100%", padding: "12px 16px", borderRadius: 12, border: `1.5px solid ${C.purpleLight}66`, fontSize: 14 }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 13, fontWeight: 600, color: C.mid, display: "block", marginBottom: 6 }}>Service Area *</label>
                    <select value={reqCity} onChange={e => setReqCity(e.target.value)} style={{ width: "100%", padding: "12px 16px", borderRadius: 12, border: `1.5px solid ${C.purpleLight}66`, fontSize: 14, background: C.white }}>
                      <option value="Kanchipuram">Kanchipuram</option>
                      <option value="Sriperumbudur">Sriperumbudur</option>
                    </select>
                  </div>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={{ fontSize: 13, fontWeight: 600, color: C.mid, display: "block", marginBottom: 6 }}>NGO Address *</label>
                    <input value={reqAddress} onChange={e => setReqAddress(e.target.value)} required placeholder="Pickup address inside Sriperumbudur or Kanchipuram" style={{ width: "100%", padding: "12px 16px", borderRadius: 12, border: `1.5px solid ${C.purpleLight}66`, fontSize: 14 }} />
                  </div>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={{ fontSize: 13, fontWeight: 600, color: C.mid, display: "block", marginBottom: 6 }}>Additional Requirement Details</label>
                    <textarea rows={3} value={reqDetails} onChange={e => setReqDetails(e.target.value)} placeholder="e.g. Need cooked meals twice daily, prefer vegetarian, deliver before 11 AM" style={{ width: "100%", padding: "12px 16px", borderRadius: 12, border: `1.5px solid ${C.purpleLight}66`, fontSize: 14, resize: "vertical" }} />
                  </div>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <Btn type="submit" disabled={postingReq} style={{ background: gradAccent, color: C.white, padding: "13px 26px", borderRadius: 12, fontSize: 14 }}>
                      {postingReq ? "Saving…" : "Save Requirement →"}
                    </Btn>
                  </div>
                </form>
              </div>

              <div style={{ background: C.white, borderRadius: 22, padding: "24px 28px", boxShadow: "0 6px 24px rgba(0,0,0,0.03)" }}>
                <h4 style={{ fontSize: 17, fontWeight: 700, color: C.dark, marginBottom: 12 }}>Saved Requirements ({requirements.length})</h4>
                {requirements.length === 0 ? (
                  <div style={{ fontSize: 13, color: C.muted }}>No food requirements submitted yet.</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {requirements.map(r => (
                      <div key={r._id} style={{ background: C.offWhite, borderRadius: 12, padding: "12px 14px", fontSize: 13 }}>
                        <strong>{r.foodName}</strong> · {r.requiredQuantity} {r.unit} · {r.peopleCount} people · {r.city}
                        {r.details && <div style={{ color: C.mid, marginTop: 4 }}>{r.details}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
