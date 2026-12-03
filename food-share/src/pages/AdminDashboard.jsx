import { useEffect, useState } from "react";
import { C, gradBanner, Btn, Navbar } from "../shared";
import {
  fetchAdminDashboard,
  fetchAdminNgos,
  fetchAdminDonors,
  fetchAdminDonations,
  fetchAdminRequests,
} from "../api";

const card = { background: C.white, borderRadius: 18, padding: 20, boxShadow: "0 6px 24px rgba(0,0,0,0.04)" };

export default function AdminDashboard({ navigate, user, onLogout }) {
  const [tab, setTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState(null);
  const [ngos, setNgos] = useState([]);
  const [donors, setDonors] = useState([]);
  const [donations, setDonations] = useState([]);
  const [requests, setRequests] = useState([]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [dash, ngoRes, donorRes, donationRes, reqRes] = await Promise.all([
          fetchAdminDashboard().catch(() => null),
          fetchAdminNgos({}).catch(() => null),
          fetchAdminDonors({}).catch(() => null),
          fetchAdminDonations({}).catch(() => null),
          fetchAdminRequests({}).catch(() => null),
        ]);
        setDashboard(dash?.success ? dash : null);
        setNgos(ngoRes?.ngos || []);
        setDonors(donorRes?.donors || []);
        setDonations(donationRes?.donations || []);
        setRequests(reqRes?.requests || []);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const stats = dashboard?.stats || {};

  return (
    <>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;900&family=DM+Sans:wght@400;500;600;700&display=swap'); html,body{font-family:'DM Sans',sans-serif;background:${C.bg};color:${C.dark}}`}</style>
      <Navbar navigate={navigate} user={user} onLogout={onLogout} scrolled={true} />
      <div style={{ minHeight: "100vh", paddingTop: 80, background: C.bg }}>
        <div style={{ background: gradBanner, padding: "40px 40px 72px", textAlign: "center" }}>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: 3, color: "rgba(255,255,255,0.75)", textTransform: "uppercase" }}>Admin Control Panel</span>
          <h1 style={{ fontFamily: "'Playfair Display',serif", fontSize: "clamp(26px,3.6vw,40px)", color: C.white, marginTop: 8 }}>FoodShare Monitoring</h1>
          <p style={{ color: "rgba(255,255,255,0.85)", marginTop: 8, fontSize: 14 }}>Sriperumbudur & Kanchipuram only.</p>
        </div>

        <div style={{ maxWidth: 1180, margin: "-42px auto 70px", padding: "0 22px" }}>
          <div style={{ ...card, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {["overview", "ngos", "donors", "donations", "requests"].map(t => (
                <button key={t} onClick={() => setTab(t)} style={{ padding: "9px 16px", borderRadius: 24, border: "none", cursor: "pointer", fontWeight: 700, fontSize: 12, background: tab === t ? C.purple : C.purplePale, color: tab === t ? C.white : C.purple, textTransform: "capitalize" }}>{t}</button>
              ))}
            </div>
            <Btn onClick={() => navigate("/admin-certs")} style={{ background: "#4A148C", color: C.white, padding: "9px 16px", borderRadius: 24, fontSize: 12 }}>🛡️ Review Certificates</Btn>
          </div>

          {loading ? <div style={{ ...card, textAlign: "center", padding: 50 }}>Loading admin data…</div> : null}

          {!loading && tab === "overview" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 14 }}>
              {[
                ["Verified NGOs", stats.verifiedNgos ?? ngos.filter(n => n.verified).length, "#2E7D32", "#E8F5E9"],
                ["Pending NGOs", stats.pendingNgos ?? ngos.filter(n => !n.verified).length, "#E65100", "#FFF8E1"],
                ["Donors", stats.donors ?? donors.length, C.purple, C.purplePale],
                ["Donations", stats.donations ?? donations.length, "#1565C0", "#E3F2FD"],
                ["Pending Requests", stats.pendingRequests ?? requests.filter(r => r.status === "Pending").length, "#C62828", "#FFEBEE"],
                ["Completed", stats.completed ?? requests.filter(r => r.status === "Completed").length, "#4A148C", "#EDE7F6"],
              ].map(([label, value, color, bg]) => (
                <div key={label} style={{ ...card, textAlign: "center" }}>
                  <div style={{ width: 46, height: 46, margin: "0 auto 10px", borderRadius: 14, background: bg, color, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 18 }}>{value}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: C.dark }}>{label}</div>
                </div>
              ))}
            </div>
          )}

          {!loading && tab === "ngos" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {ngos.map(n => (
                <div key={n._id} style={card}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontWeight: 800, color: C.dark }}>{n.orgName}</div>
                      <div style={{ fontSize: 12, color: C.muted }}>{n.name} · {n.email} · {n.phone}</div>
                      <div style={{ fontSize: 12, color: C.mid, marginTop: 4 }}>📍 {n.pickupAddress || n.city} · {n.city}</div>
                    </div>
                    <span style={{ alignSelf: "flex-start", padding: "6px 12px", borderRadius: 20, fontSize: 12, fontWeight: 800, background: n.verified ? "#E8F5E9" : "#FFF8E1", color: n.verified ? "#2E7D32" : "#E65100" }}>{n.verified ? "Verified" : "Pending"}</span>
                  </div>
                </div>
              ))}
              {ngos.length === 0 && <div style={card}>No NGOs registered.</div>}
            </div>
          )}

          {!loading && tab === "donors" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {donors.map(d => (
                <div key={d._id} style={card}>
                  <div style={{ fontWeight: 800, color: C.dark }}>{d.name || d.fullName || "Donor"}</div>
                  <div style={{ fontSize: 12, color: C.muted }}>{d.email} · {d.phone}</div>
                  <div style={{ fontSize: 12, color: C.mid, marginTop: 4 }}>📍 {d.address || d.city || "—"} · Donations: {d.donationsCount ?? 0}</div>
                </div>
              ))}
              {donors.length === 0 && <div style={card}>No donors registered.</div>}
            </div>
          )}

          {!loading && tab === "donations" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {donations.map(d => (
                <div key={d._id} style={card}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontWeight: 800, color: C.dark }}>🍱 {d.foodName} — {d.quantity} {d.unit}</div>
                      <div style={{ fontSize: 12, color: C.muted }}>{d.donorName} · {d.donorEmail} · {d.city}</div>
                      <div style={{ fontSize: 12, color: C.mid, marginTop: 4 }}>Accepted by: {d.acceptedBy?.orgName || "—"} · Route: {d.matchingRoute || "available"}</div>
                    </div>
                    <span style={{ padding: "6px 12px", borderRadius: 20, fontSize: 12, fontWeight: 800, background: d.status === "Accepted" ? "#E8F5E9" : d.status === "Completed" ? "#EDE7F6" : "#FFF8E1", color: d.status === "Accepted" ? "#2E7D32" : d.status === "Completed" ? "#4A148C" : "#E65100" }}>{d.status}</span>
                  </div>
                </div>
              ))}
              {donations.length === 0 && <div style={card}>No donations found.</div>}
            </div>
          )}

          {!loading && tab === "requests" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {requests.map(r => (
                <div key={r._id} style={card}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontWeight: 800, color: C.dark }}>🍱 {r.foodName} — {r.quantity} {r.unit}</div>
                      <div style={{ fontSize: 12, color: C.muted }}>Donor: {r.donorName} · NGO: {r.targetOrg?.orgName}</div>
                      <div style={{ fontSize: 12, color: C.mid, marginTop: 4 }}>Type: {r.requestType || "request"} · Distance: {r.distanceKm ?? "—"} km</div>
                    </div>
                    <span style={{ padding: "6px 12px", borderRadius: 20, fontSize: 12, fontWeight: 800, background: r.status === "Accepted" ? "#E8F5E9" : r.status === "Rejected" ? "#FFEBEE" : "#FFF8E1", color: r.status === "Accepted" ? "#2E7D32" : r.status === "Rejected" ? "#C62828" : "#E65100" }}>{r.status}</span>
                  </div>
                </div>
              ))}
              {requests.length === 0 && <div style={card}>No donation requests found.</div>}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
