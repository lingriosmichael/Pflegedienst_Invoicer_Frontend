"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { messageOf } from "@/lib/error-text";
import { Loader2, Plus, Search, TriangleAlert, Users } from "lucide-react";
import {
  listPatientsAPI,
  createPatientAPI,
  updatePatientAPI,
  deletePatientAPI,
  setServicePacketStartAPI,
  type Patient,
  type PatientWrite,
} from "@/lib/api";
import {
  FIELD_PARAM,
  MONTH_PARAM,
  PACKET_FIELD,
  PATIENT_PARAM,
  linkedStartMonth,
  type PacketAction,
} from "@/lib/service-packet";
import { PartialSaveError, savePatient } from "@/lib/save-patient";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { PageHeader } from "@/components/ui/page-header";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PatientFilters } from "@/components/patients/patient-filters";
import { PatientsTable } from "@/components/patients/patients-table";
import { PatientFormDialog } from "@/components/patients/patient-form-dialog";
import { PatientDetailDialog } from "@/components/patients/patient-detail-dialog";

function matchesSearch(patient: Patient, query: string): boolean {
  if (!query.trim()) return true;
  const haystack = [
    patient.name,
    // P4: "ID" means the Versicherungsnummer to staff, not the internal pat_… id.
    patient.insurance_number,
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

function PatientsPageContent() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [search, setSearch] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [viewingPatient, setViewingPatient] = useState<Patient | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Patient | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [focusPacket, setFocusPacket] = useState(false);
  // Month being billed when opened from the packet block: the start month default.
  const [startMonthDefault, setStartMonthDefault] = useState<string | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["patients"],
    queryFn: () => listPatientsAPI().then((d) => d.patients || []),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["patients"] });

  // Deep link from the issuing page: open the patient's form at the Leistungspaket.
  // Handled once per link while rendering (no effect needed), then removed from the URL.
  const linkedId = searchParams.get(PATIENT_PARAM);
  const linkedField = searchParams.get(FIELD_PARAM);
  const [handledLink, setHandledLink] = useState<string | null>(null);
  const [linkNotFound, setLinkNotFound] = useState(false);
  if (linkedId && data && handledLink !== linkedId) {
    const linked = data.find((p) => String(p.id) === linkedId) ?? null;
    setHandledLink(linkedId);
    setLinkNotFound(!linked);
    if (linked) {
      setEditingPatient(linked);
      setFocusPacket(linkedField === PACKET_FIELD);
      setStartMonthDefault(linkedField === PACKET_FIELD ? linkedStartMonth(searchParams.get(MONTH_PARAM)) : null);
      setSubmitError(null);
      setFormOpen(true);
    }
  }
  useEffect(() => {
    if (handledLink && linkedId === handledLink) router.replace(pathname, { scroll: false });
  }, [handledLink, linkedId, router, pathname]);

  const createMutation = useMutation({
    mutationFn: (patient: PatientWrite) => createPatientAPI(patient),
    onSuccess: () => {
      toast.success("Patient angelegt.");
      setFormOpen(false);
      invalidate();
    },
    onError: (e) => setSubmitError(messageOf(e, "Der Patient konnte nicht angelegt werden.")),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, patient, packet }: { id: string | number; patient: PatientWrite; packet: PacketAction }) =>
      savePatient(id, patient, packet, { updatePatient: updatePatientAPI, setPacketStart: setServicePacketStartAPI }),
    onSuccess: () => {
      toast.success("Patient gespeichert.");
      setFormOpen(false);
      setEditingPatient(null);
      invalidate();
    },
    onError: (e) => {
      // The start month is saved: the list must show it even though the dialog stays open.
      if (e instanceof PartialSaveError) invalidate();
      setSubmitError(messageOf(e, "Die Änderungen konnten nicht gespeichert werden."));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string | number) => deletePatientAPI(id),
    onSuccess: () => {
      toast.success("Patient gelöscht.");
      setDeleteTarget(null);
      invalidate();
    },
  });

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.filter((p) => matchesSearch(p, search));
  }, [data, search]);

  const handleSubmit = (values: PatientWrite, packet: PacketAction) => {
    setSubmitError(null);
    if (editingPatient) {
      updateMutation.mutate({ id: editingPatient.id, patient: values, packet });
    } else {
      createMutation.mutate(values);
    }
  };

  const openForm = (patient: Patient | null) => {
    setEditingPatient(patient);
    setFocusPacket(false);
    setStartMonthDefault(null);
    setSubmitError(null);
    setFormOpen(true);
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Patienten"
        actions={
          <Button onClick={() => openForm(null)}>
            <Plus strokeWidth={1.75} aria-hidden="true" />
            Neuer Patient
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
      <PatientFilters search={search} onSearchChange={setSearch} />

      {linkNotFound && (
        <Alert variant="warning">
          <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
          <AlertDescription>Der verlinkte Patient wurde nicht gefunden. Er wurde vielleicht gelöscht.</AlertDescription>
        </Alert>
      )}

      {error ? (
        <Alert variant="destructive">
          <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
          <AlertTitle>Patienten konnten nicht geladen werden.</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <p>Die Patientenliste konnte nicht geladen werden. Bitte versuchen Sie es erneut.</p>
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
              Erneut versuchen
            </Button>
          </AlertDescription>
        </Alert>
      ) : isLoading ? (
        <Card className="gap-0 py-0">
          <CardContent>
            <TableSkeleton
              label="Patienten werden geladen"
              flush
              containerClassName="border-y-0"
              columns={[
                { label: "Name", bar: "w-36" },
                { label: "Geburtsdatum", bar: "w-20" },
                { label: "Pflegegrad", bar: "w-8" },
                { label: "Leistungspaket", bar: "w-16" },
                { label: "Adresse", bar: "w-56" },
                {},
              ]}
            />
          </CardContent>
        </Card>
      ) : data && data.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Noch keine Patienten angelegt."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Keine Patienten gefunden."
          action={
            <Button variant="outline" onClick={() => setSearch("")}>
              Suche zurücksetzen
            </Button>
          }
        />
      ) : (
        <Card className="gap-0 py-0">
          <CardContent>
            <PatientsTable
              patients={filtered}
              onEdit={openForm}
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
          if (!open) {
            setEditingPatient(null);
            setSubmitError(null);
          }
        }}
        patient={editingPatient}
        onSubmit={handleSubmit}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
        submitError={submitError}
        focusPacket={focusPacket}
        startMonthDefault={startMonthDefault}
      />

      <PatientDetailDialog
        patient={viewingPatient}
        open={!!viewingPatient}
        onOpenChange={(open) => !open && setViewingPatient(null)}
        onEdit={(patient) => {
          setViewingPatient(null);
          openForm(patient);
        }}
      />

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (open) return;
          setDeleteTarget(null);
          deleteMutation.reset();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>„{deleteTarget?.name}“ löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              Der Patient wird aus der Patientenliste entfernt. Das lässt sich nicht rückgängig machen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* X4: the error stays in the dialog, next to the action, instead of a toast. */}
          {deleteMutation.isError && (
            <Alert variant="destructive" role="alert">
              <TriangleAlert strokeWidth={1.75} aria-hidden="true" />
              <AlertDescription>{messageOf(deleteMutation.error, "Der Patient konnte nicht gelöscht werden.")}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <Button
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              disabled={deleteMutation.isPending}
              className="border-red bg-red text-text-inverse hover:bg-red/90"
            >
              {deleteMutation.isPending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              Patient löschen
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function PatientsPage() {
  // useSearchParams needs a Suspense boundary for the static build.
  return (
    <Suspense fallback={null}>
      <PatientsPageContent />
    </Suspense>
  );
}
