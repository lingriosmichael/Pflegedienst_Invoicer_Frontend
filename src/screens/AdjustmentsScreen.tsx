
import { pageWrapper, title } from "../styles";
import { Card } from "../components/Card";
import { PrimaryButton } from "../components/PrimaryButton";

export default function AdjustmentsScreen() {
  return (
    <div style={pageWrapper}>
      <Card>
        <h2 style={title}>Anpassungen</h2>

        <PrimaryButton>👤 Patientendaten ergänzen</PrimaryButton>
        <PrimaryButton>✅ Leistungsdaten überprüfen</PrimaryButton>
        <PrimaryButton>🔄 Fehlerhafte Abrechnungen erneut verarbeiten</PrimaryButton>
        <PrimaryButton>🖨️ Einzelne Rechnung erneut erstellen</PrimaryButton>
      </Card>
    </div>
  );
}