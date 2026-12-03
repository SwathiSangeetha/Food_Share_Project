import { C, gradHero, gradAccent, Btn, Navbar } from "../shared";

const STEPS = [
  {
    number: 1,
    title: "Post your food",
    description: "Enter food name, quantity, cooked time, and pickup location in Sriperumbudur or Kanchipuram.",
    icon: "📋",
    color: "#7B1FA2",
  },
  {
    number: 2,
    title: "Discover nearby",
    description: "Google Places & verified NGO registry show nearby NGOs, temples, and hospitals.",
    icon: "📍",
    color: "#E65100",
  },
  {
    number: 3,
    title: "Two-way request",
    description: "Send donation requests to an organization; they Accept or Reject in real time.",
    icon: "🤝",
    color: "#2E7D32",
  },
  {
    number: 4,
    title: "Food handover",
    description: "Track status from Pending → Accepted → Completed after handover. Nothing wasted.",
    icon: "🚚",
    color: "#1565C0",
  },
];

export default function DonorFlow({ navigate, user, onLogout }) {
  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;900&family=DM+Sans:wght@400;500;600;700&display=swap');
        .flow-card { animation: fadeIn 0.6s ease both; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
        .step-card { transition: all 0.3s ease; }
        .step-card:hover { transform: translateY(-8px); box-shadow: 0 16px 40px rgba(0,0,0,0.12); }
      `}</style>

      <Navbar navigate={navigate} user={user} onLogout={onLogout} scrolled={false} />

      <div style={{ minHeight: "100vh", background: gradHero, padding: "100px 20px 60px" }}>
        <div className="flow-card" style={{ maxWidth: 1100, margin: "0 auto" }}>
          
          {/* Header */}
          <div style={{ textAlign: "center", marginBottom: 60 }}>
            <div style={{ width: 80, height: 80, background: gradAccent, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 40, margin: "0 auto 24px", boxShadow: `0 12px 32px ${C.pink}44` }}>🍱</div>
            <h1 style={{ fontFamily: "'Playfair Display',serif", fontSize: "clamp(32px,4vw,48px)", fontWeight: 900, color: C.white, marginBottom: 16 }}>
              How Food Donation Works
            </h1>
            <p style={{ color: "rgba(255,255,255,0.9)", fontSize: 18, maxWidth: 600, margin: "0 auto" }}>
              A simple 4-step process to connect your surplus food with those who need it in Sriperumbudur & Kanchipuram.
            </p>
          </div>

          {/* Steps Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 32, marginBottom: 48 }}>
            {STEPS.map((step, index) => (
              <div
                key={step.number}
                className="step-card"
                style={{
                  background: "rgba(255,255,255,0.98)",
                  borderRadius: 24,
                  padding: 32,
                  boxShadow: "0 8px 32px rgba(0,0,0,0.1)",
                  position: "relative",
                  overflow: "hidden",
                }}
              >
                {/* Step Number Badge */}
                <div style={{
                  position: "absolute",
                  top: 20,
                  right: 20,
                  width: 40,
                  height: 40,
                  borderRadius: "50%",
                  background: step.color,
                  color: C.white,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 900,
                  fontSize: 18,
                }}>
                  {step.number}
                </div>

                {/* Icon */}
                <div style={{
                  width: 80,
                  height: 80,
                  borderRadius: 20,
                  background: `${step.color}15`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 40,
                  marginBottom: 20,
                }}>
                  {step.icon}
                </div>

                {/* Title */}
                <h3 style={{
                  fontFamily: "'Playfair Display',serif",
                  fontSize: 22,
                  fontWeight: 900,
                  color: C.dark,
                  marginBottom: 12,
                }}>
                  {step.title}
                </h3>

                {/* Description */}
                <p style={{
                  fontSize: 15,
                  color: C.mid,
                  lineHeight: 1.6,
                  margin: 0,
                }}>
                  {step.description}
                </p>

                {/* Decorative line */}
                <div style={{
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                  height: 4,
                  background: step.color,
                }} />
              </div>
            ))}
          </div>

          {/* Flow Visual */}
          <div style={{
            background: "rgba(255,255,255,0.98)",
            borderRadius: 24,
            padding: 40,
            boxShadow: "0 8px 32px rgba(0,0,0,0.1)",
            marginBottom: 48,
          }}>
            <h2 style={{ fontFamily: "'Playfair Display',serif", fontSize: 28, fontWeight: 900, color: C.dark, marginBottom: 32, textAlign: "center" }}>
              Visual Flow
            </h2>
            
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
              {STEPS.map((step, index) => (
                <div key={step.number} style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 200 }}>
                  <div style={{
                    width: 60,
                    height: 60,
                    borderRadius: 16,
                    background: step.color,
                    color: C.white,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 28,
                    fontWeight: 700,
                  }}>
                    {step.icon}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, color: C.muted, textTransform: "uppercase", fontWeight: 700 }}>Step {step.number}</div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: C.dark }}>{step.title}</div>
                  </div>
                  {index < STEPS.length - 1 && (
                    <div style={{ fontSize: 24, color: C.purpleLight }}>→</div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* CTA Section */}
          <div style={{ textAlign: "center" }}>
            <h2 style={{ fontFamily: "'Playfair Display',serif", fontSize: 28, fontWeight: 900, color: C.white, marginBottom: 16 }}>
              Ready to Make a Difference?
            </h2>
            <p style={{ color: "rgba(255,255,255,0.85)", fontSize: 16, marginBottom: 32 }}>
              Start donating food in just a few clicks. Every meal counts.
            </p>
            <Btn
              onClick={() => navigate("/donor-register")}
              style={{
                background: gradAccent,
                color: C.white,
                padding: "18px 48px",
                borderRadius: 50,
                fontSize: 18,
                fontWeight: 700,
                boxShadow: `0 12px 32px ${C.pink}44`,
                display: "inline-flex",
                alignItems: "center",
                gap: 12,
              }}
            >
              🍱 Start Donating Now →
            </Btn>
          </div>

          {/* Service Area Notice */}
          <div style={{
            marginTop: 48,
            padding: 24,
            background: "rgba(255,255,255,0.15)",
            borderRadius: 16,
            border: "1px solid rgba(255,255,255,0.3)",
            textAlign: "center",
          }}>
            <div style={{ fontSize: 14, color: "rgba(255,255,255,0.9)", fontWeight: 600, marginBottom: 8 }}>
              📍 Service Area
            </div>
            <div style={{ fontSize: 16, color: C.white, fontWeight: 700 }}>
              Sriperumbudur & Kanchipuram, Tamil Nadu
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
