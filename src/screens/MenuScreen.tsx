import { pageWrapper, title } from "../styles";
import logo from "../assets/logo.png";
import { NavFn } from "../types";

interface MenuCardItemProps {
  icon: string;
  title: string;
  description: string;
  onClick: () => void;
}

function MenuCardItem({ icon, title, description, onClick }: MenuCardItemProps) {
  return (
    <div
      onClick={onClick}
      style={{
        backgroundColor: "white",
        borderRadius: "12px",
        padding: "24px",
        textAlign: "center",
        cursor: "pointer",
        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.1)",
        transition: "all 0.3s ease",
        border: "1px solid #e0e0e0",
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.boxShadow = "0 4px 16px rgba(0, 0, 0, 0.15)";
        (e.currentTarget as HTMLElement).style.transform = "translateY(-4px)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.boxShadow = "0 2px 8px rgba(0, 0, 0, 0.1)";
        (e.currentTarget as HTMLElement).style.transform = "translateY(0)";
      }}
    >
      <div style={{ fontSize: "48px", marginBottom: "12px" }}>{icon}</div>
      <h3 style={{ margin: "12px 0", fontSize: "18px", fontWeight: "600", color: "#333" }}>
        {title}
      </h3>
      <p style={{ margin: "8px 0 0 0", fontSize: "13px", color: "#666", lineHeight: "1.4" }}>
        {description}
      </p>
    </div>
  );
}

export default function MenuScreen({ onGo }: { onGo: NavFn }) {
  return (
    <div style={{ ...pageWrapper, padding: "40px 20px" }}>
      <div style={{ maxWidth: "1400px", margin: "0 auto" }}>
        <div style={{ marginBottom: 40, textAlign: "center" }}>
          <img src={logo} alt="Logo" style={{ width: 80, marginBottom: 10 }} />
          <h1 style={{ ...title, marginBottom: 0, fontSize: 28, color: "#333" }}>
            Pflegedienst Jung Managementsystem
          </h1>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "20px", marginBottom: "20px" }}>
          <MenuCardItem 
            icon="📑"
            title="Privatrechnungen (KI)"
            description="Automatische Generierung von Privatrechnungen"
            onClick={() => onGo("abrechnungen")}
          />
          <MenuCardItem 
            icon="👥"
            title="Patienten"
            description="Patientendaten hinzufügen und bearbeiten"
            onClick={() => onGo("patients")}
          />
          <MenuCardItem 
            icon="📊"
            title="Analytics"
            description="Daten-Analyse und Reports"
            onClick={() => onGo("ai_analytics")}
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "20px" }}>
          <MenuCardItem 
            icon="⏮️"
            title="Vorherige Importe"
            description="Zuvor hochgeladene PDFs erneut importieren"
            onClick={() => onGo("previous_imports")}
          />
          <MenuCardItem 
            icon="⚙️"
            title="Admin / Utilities"
            description="Verwaltung und Systemtools"
            onClick={() => onGo("admin")}
          />
        </div>
      </div>
    </div>
  );
}