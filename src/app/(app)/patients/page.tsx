"use client";

import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { Plus, Search, TriangleAlert, Users } from "lucide-react";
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
      toast.success("Patient angelegt.");
      setFormOpen(false);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Der Patient konnte nicht angelegt werden."),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, patient }: { id: string | number; patient: Partial<Patient> }) =>
      updatePatientAPI(id, patient),
    onSuccess: () => {
      toast.success("Patient gespeichert.");
      setFormOpen(false);
      setEditingPatient(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Die Änderungen konnten nicht gespeichert werden."),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string | number) => deletePatientAPI(id),
    onSuccess: () => {
      toast.success("Patient gelöscht.");
      setDeleteTarget(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Der Patient konnte nicht gelöscht werden."),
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
        toast.error("Bitte geben Sie Name und Versicherungsnummer ein.");
        return;
      }
      createMutation.mutate(values);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Patienten"
        description="Stammdaten der Patienten anlegen, ansehen und bearbeiten."
        actions={
          <Button
            onClick={() => {
              setEditingPatient(null);
              setFormOpen(true);
            }}
          >
            <Plus strokeWidth={1.75} aria-hidden="true" />
            Neuer Patient
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
      <PatientFilters search={search} onSearchChange={setSearch} />

      {error && (
        <Alert variant="destructive">
          <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
          <AlertTitle>Patienten konnten nicht geladen werden.</AlertTitle>
          <AlertDescription>Die Patientenliste konnte nicht geladen werden. Bitte versuchen Sie es erneut.</AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <Card>
          <CardContent className="flex flex-col gap-2" role="status" aria-label="Patienten werden geladen">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </CardContent>
        </Card>
      ) : data && data.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Noch keine Patienten angelegt."
          description="Legen Sie den ersten Patienten mit „Neuer Patient“ an."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Keine Patienten gefunden."
          description="Versuchen Sie einen anderen Suchbegriff."
          action={
            <Button variant="outline" onClick={() => setSearch("")}>
              Suche zurücksetzen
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
      </div>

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
              className="border-red bg-red text-white hover:bg-red/90"
            >
              Löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
