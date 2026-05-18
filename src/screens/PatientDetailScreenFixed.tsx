import { useState, useEffect } from "react";
import { pageWrapper, title } from "../styles";
import { Card } from "../components/Card";
import { PrimaryButton } from "../components/PrimaryButton";
import { NavFn } from "../types";
import { getPatientAPI, updatePatientAPI, deletePatientAPI } from "../api";

export default function PatientDetailScreen({
  patientId,
  onGo,
}: {
  patientId: number | null;
  onGo: NavFn;
}) {
  const [patient, setPatient] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    date_of_birth: "",
    insurance_number: "",
    care_level: "",
    street_name: "",
    street_number: "",
    postal_code: "",
    city: "",
    debtor_id: "",
    include_service_packet: false,
  });

  useEffect(() => {
    if (patientId) {
      loadPatient();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientId]);

  const loadPatient = async () => {
    if (!patientId) return;
    setLoading(true);
    try {
      const data = await getPatientAPI(patientId);
      setPatient(data.patient);
      // Map API response to form data structure with type assertion
      const patient = data.patient as any;
      setFormData({
        name: patient.name || "",
        date_of_birth: patient.date_of_birth || patient.birthdate || "",
        insurance_number: patient.insurance_number || "",
        care_level: patient.care_level || "",
        street_name: patient.street_name || "",
        street_number: patient.street_number || "",
        postal_code: patient.postal_code || "",
        city: patient.city || "",
        debtor_id: patient.debtor_id || patient.debtor_number || "",
        include_service_packet: patient.include_service_packet || false,
      });
    } catch (e: any) {
      alert("Fehler beim Laden des Patienten: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!patientId) return;
    try {
      await updatePatientAPI(patientId, formData);
      alert("✅ Patient aktualisiert");
      setIsEditing(false);
      await loadPatient();
    } catch (e: any) {
      alert("Fehler: " + e.message);
    }
  };

  const handleDelete = async () => {
    if (!patientId || !confirm("Wirklich löschen?")) return;
    try {
      await deletePatientAPI(patientId);
      alert("✅ Patient gelöscht");
      onGo("patients");
    } catch (e: any) {
      alert("Fehler: " + e.message);
    }
  };

  if (loading) return <div style={pageWrapper}>⏳ Lädt...</div>;
  if (!patient) return <div style={pageWrapper}>Patient nicht gefunden</div>;

  return (
    <div style={pageWrapper}>
      <Card>
        <h2 style={title}>{isEditing ? "Bearbeite: " + patient.name : patient.name}</h2>

        {isEditing ? (
          <div>
            <input
              type="text"
              placeholder="Name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              style={{ width: "100%", padding: 8, marginBottom: 8 }}
            />
            <input
              type="text"
              placeholder="Geburtsdatum (YYYY-MM-DD)"
              value={formData.date_of_birth}
              onChange={(e) => setFormData({ ...formData, date_of_birth: e.target.value })}
              style={{ width: "100%", padding: 8, marginBottom: 8 }}
            />
            <input
              type="text"
              placeholder="Versicherungsnummer"
              value={formData.insurance_number}
              onChange={(e) => setFormData({ ...formData, insurance_number: e.target.value })}
              style={{ width: "100%", padding: 8, marginBottom: 8 }}
            />
            <input
              type="text"
              placeholder="Pflegestufe"
              value={formData.care_level}
              onChange={(e) => setFormData({ ...formData, care_level: e.target.value })}
              style={{ width: "100%", padding: 8, marginBottom: 8 }}
            />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
              <input
                type="text"
                placeholder="Straße"
                value={formData.street_name}
                onChange={(e) => setFormData({ ...formData, street_name: e.target.value })}
                style={{ padding: 8 }}
              />
              <input
                type="text"
                placeholder="Hausnummer"
                value={formData.street_number}
                onChange={(e) => setFormData({ ...formData, street_number: e.target.value })}
                style={{ padding: 8 }}
              />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
              <input
                type="text"
                placeholder="PLZ"
                value={formData.postal_code}
                onChange={(e) => setFormData({ ...formData, postal_code: e.target.value })}
                style={{ padding: 8 }}
              />
              <input
                type="text"
                placeholder="Stadt"
                value={formData.city}
                onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                style={{ padding: 8 }}
              />
            </div>
            <input
              type="text"
              placeholder="Schuldnernummer"
              value={formData.debtor_id}
              onChange={(e) => setFormData({ ...formData, debtor_id: e.target.value })}
              style={{ width: "100%", padding: 8, marginBottom: 8 }}
            />
            <label style={{ display: "flex", alignItems: "center", marginBottom: 12 }}>
              <input
                type="checkbox"
                checked={formData.include_service_packet}
                onChange={(e) => setFormData({ ...formData, include_service_packet: e.target.checked })}
                style={{ marginRight: 8 }}
              />
              Servicepaket einschließen
            </label>

            <div style={{ display: "flex", gap: 8 }}>
              <PrimaryButton onClick={handleSave}>✅ Speichern</PrimaryButton>
              <PrimaryButton onClick={() => setIsEditing(false)}>✕ Abbrechen</PrimaryButton>
            </div>
          </div>
        ) : (
          <div>
            {(() => {
              const p = patient as any;
              return (
                <>
                  <div style={{ marginBottom: 12 }}>
                    <strong>Name:</strong> {p.name}
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <strong>Geburtsdatum:</strong> {p.date_of_birth || p.birthdate}
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <strong>Versicherungsnummer:</strong> {p.insurance_number}
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <strong>Pflegestufe:</strong> {p.care_level}
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <strong>Straße:</strong> {p.street_name || ""}
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <strong>Hausnummer:</strong> {p.street_number || ""}
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <strong>PLZ:</strong> {p.postal_code || ""}
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <strong>Stadt:</strong> {p.city || ""}
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <strong>Schuldnernummer:</strong> {p.debtor_id || p.debtor_number}
                  </div>
                  <div style={{ marginBottom: 16 }}>
                    <strong>Servicepaket:</strong> {p.include_service_packet ? "✓ Ja" : "✗ Nein"}
                  </div>

                  <div style={{ display: "flex", gap: 8 }}>
                    <PrimaryButton onClick={() => setIsEditing(true)}>✏️ Bearbeiten</PrimaryButton>
                    <PrimaryButton onClick={handleDelete} style={{ background: "#c62828" }}>
                      🗑️ Löschen
                    </PrimaryButton>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </Card>
    </div>
  );
}
