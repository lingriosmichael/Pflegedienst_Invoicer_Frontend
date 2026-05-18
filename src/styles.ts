export const teal = "#00897B";
export const tealDark = "#00695C";

export const pageWrapper: React.CSSProperties = {
  height: "100vh",
  backgroundColor: teal,
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  position: "relative",
};

export const card: React.CSSProperties = {
  backgroundColor: "white",
  borderRadius: 16,
  padding: 30,
  width: 360,
  boxShadow: "0 6px 16px rgba(0,0,0,0.25)",
  textAlign: "center",
};

export const title: React.CSSProperties = {
  marginBottom: 20,
  color: tealDark,
  fontWeight: "bold",
  fontSize: 20,
};

export const primaryButtonStyle: React.CSSProperties = {
  width: "100%",
  padding: 14,
  marginBottom: 15,
  backgroundColor: teal,
  color: "white",
  fontSize: 16,
  fontWeight: "bold",
  border: "none",
  borderRadius: 10,
  cursor: "pointer",
};

export const backBtnStyle: React.CSSProperties = {
  position: "absolute",
  bottom: 20,
  left: 20,
  backgroundColor: "white",
  border: `1px solid ${teal}`,
  borderRadius: 8,
  padding: "8px 16px",
  fontSize: 14,
  color: teal,
  fontWeight: "bold",
  cursor: "pointer",
  boxShadow: "0 4px 8px rgba(0,0,0,0.1)",
};