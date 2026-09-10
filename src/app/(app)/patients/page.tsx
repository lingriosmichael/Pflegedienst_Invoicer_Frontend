"use client";

import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, TriangleAlert, Users } from "lucide-react";
import { listPatientsAPI, createPatientAPI, updatePatientAPI, deletePatientAPI, Patient } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/ui/page-header";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PatientFilters } from "@/components/patients/patient-filters";
import { PatientsTable } from "@/components/patients/patients-table";
import { PatientFormDialog, type PatientFormValues } from "@/components/patients/patient-form-dialog";
import { PatientDetailDialog } from "@/components/patients/patient-detail-dialog";

function matchesSearch(patient: Patient, query: string): boolean {
  if (!query.trim()) return true;
  const haystack = [
    patient.name,
    String(patient.id),
    patient.address,
    patient.street_name,
    patient.city,
    patient.postal_code,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(query.trim().toLowerCase());
}

export default function PatientsPage() {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [viewingPatient, setViewingPatient] = useState<Patient | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Patient | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["patients"],
    queryFn: () => listPatientsAPI().then((d) => d.patients || []),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["patients"] });

  const createMutation = useMutation({
    mutationFn: (patient: Partial<Patient>) => createPatientAPI(patient),
    onSuccess: () => {
      toast.success("Patient erstellt");
      setFormOpen(false);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Fehler beim Erstellen"),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, patient }: { id: string | number; patient: Partial<Patient> }) =>
      updatePatientAPI(id, patient),
    onSuccess: () => {
      toast.success("Patient aktualisiert");
      setFormOpen(false);
      setEditingPatient(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Fehler beim Speichern"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string | number) => deletePatientAPI(id),
    onSuccess: () => {
      toast.success("Patient gelöscht");
      setDeleteTarget(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Fehler beim Löschen"),
  });

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.filter((p) => matchesSearch(p, search));
  }, [data, search]);

  const handleSubmit = (values: PatientFormValues) => {
    if (editingPatient) {
      updateMutation.mutate({ id: editingPatient.id, patient: values });
    } else {
      if (!values.name || !values.insurance_number) {
        toast.error("Bitte Name und Versicherungsnummer eingeben");
        return;
      }
      createMutation.mutate(values);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Patientenverwaltung"
        actions={
          <Button
            variant="gradient-purple"
            onClick={() => {
              setEditingPatient(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Neuer Patient
          </Button>
        }
      />

      <PatientFilters search={search} onSearchChange={setSearch} />

      {error && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Fehler beim Laden</AlertTitle>
          <AlertDescription>Die Patientenliste konnte nicht geladen werden. Bitte versuchen Sie es erneut.</AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <Card>
          <CardContent className="flex flex-col gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </CardContent>
        </Card>
      ) : data && data.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Keine Patienten vorhanden"
          description="Starten Sie mit dem Anlegen eines neuen Patienten."
          actions={
            <Button
              onClick={() => {
                setEditingPatient(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Neuer Patient
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Keine Patienten gefunden"
          description="Passen Sie Ihre Suche oder Filter an, um Ergebnisse zu sehen."
          actions={
            <Button
              variant="outline"
              onClick={() => setSearch("")}
            >
              Filter zurücksetzen
            </Button>
          }
        />
      ) : (
        <Card>
          <CardContent>
            <PatientsTable
              patients={filtered}
              onEdit={(p) => {
                setEditingPatient(p);
                setFormOpen(true);
              }}
              onView={setViewingPatient}
              onDelete={setDeleteTarget}
            />
          </CardContent>
        </Card>
      )}

      <PatientFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditingPatient(null);
        }}
        patient={editingPatient}
        onSubmit={handleSubmit}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
      />

      <PatientDetailDialog
        patient={viewingPatient}
        open={!!viewingPatient}
        onOpenChange={(open) => !open && setViewingPatient(null)}
      />

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Patient löschen</AlertDialogTitle>
            <AlertDialogDescription>
              Wollen Sie den Patienten &quot;{deleteTarget?.name}&quot; wirklich löschen? Diese Aktion kann nicht
              rückgängig gemacht werden.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
