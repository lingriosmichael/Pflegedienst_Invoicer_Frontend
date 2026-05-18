

interface MenuCardProps {
  icon: string;
  text: string;
  onClick: () => void;
}

export function MenuCard({ icon, text, onClick }: MenuCardProps) {
  return (
    <div
      onClick={onClick}
      style={{
        width: "180px",
        height: "180px",
        backgroundColor: "white",
        borderRadius: "16px",
        boxShadow: "0 4px 8px rgba(0,0,0,0.15)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        cursor: "pointer",
        transition: "all 0.2s ease-in-out",
      }}
    >
      <div style={{ fontSize: "56px", color: "#00897B" }}>{icon}</div>
      <div style={{
        marginTop: "12px",
        fontWeight: "bold",
        fontSize: "14px",
        color: "#004D40"
      }}>
        {text}
      </div>
    </div>
  );
}