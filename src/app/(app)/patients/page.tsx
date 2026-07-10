"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Plus, Pencil, Save, X, Trash2 } from "lucide-react";
import { listPatientsAPI, createPatientAPI, updatePatientAPI, deletePatientAPI, Patient } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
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

const EMPTY_PATIENT: Partial<Patient> = {
  name: "",
  birthdate: "",
  insurance_number: "",
  care_level: "",
  street_name: "",
  street_number: "",
  postal_code: "",
  city: "",
  debtor_number: "",
  include_service_packet: false,
};

const FIELD_LABELS: { key: keyof Patient; label: string; type?: string }[] = [
  { key: "name", label: "Name" },
  { key: "birthdate", label: "Geburtsdatum", type: "date" },
  { key: "insurance_number", label: "Versicherungsnummer" },
  { key: "care_level", label: "Pflegestufe" },
  { key: "street_name", label: "Straße" },
  { key: "street_number", label: "Hausnummer" },
  { key: "postal_code", label: "Postleitzahl" },
  { key: "city", label: "Stadt" },
  { key: "debtor_number", label: "Schuldnernummer" },
];

export default function PatientsPage() {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<string | number | null>(null);
  const [editData, setEditData] = useState<Partial<Patient>>({});
  const [deleteTarget, setDeleteTarget] = useState<Patient | null>(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [newPatient, setNewPatient] = useState<Partial<Patient>>(EMPTY_PATIENT);

  const { data, isLoading, error } = useQuery({
    queryKey: ["patients"],
    queryFn: () => listPatientsAPI().then((d) => d.patients || []),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["patients"] });

  const createMutation = useMutation({
    mutationFn: (patient: Partial<Patient>) => createPatientAPI(patient),
    onSuccess: () => {
      toast.success("Patient erstellt");
      setOpenDialog(false);
      setNewPatient(EMPTY_PATIENT);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Fehler beim Erstellen"),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, patient }: { id: string | number; patient: Partial<Patient> }) =>
      updatePatientAPI(id, patient),
    onSuccess: () => {
      toast.success("Patient aktualisiert");
      setEditingId(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Fehler beim Speichern"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string | number) => deletePatientAPI(id),
    onSuccess: () => {
      toast.success("Patient gelöscht");
      setDeleteTarget(null);
      if (editingId === deleteTarget?.id) setEditingId(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Fehler beim Löschen"),
  });

  const startEdit = (patient: Patient) => {
    setEditingId(patient.id);
    setEditData(patient);
  };

  const handleCreate = () => {
    if (!newPatient.name || !newPatient.insurance_number) {
      toast.error("Bitte Name und Versicherungsnummer eingeben");
      return;
    }
    createMutation.mutate(newPatient);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Patienten verwalten</h1>
        <Button onClick={() => setOpenDialog(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Neuer Patient
        </Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>Fehler beim Laden der Patienten</AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : data && data.length === 0 ? (
        <Alert>
          <AlertDescription>Keine Patienten vorhanden.</AlertDescription>
        </Alert>
      ) : (
        <Card>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Geburtsdatum</TableHead>
                  <TableHead>Versicherungs#</TableHead>
                  <TableHead>Stufe</TableHead>
                  <TableHead>Straße</TableHead>
                  <TableHead>Hausnummer</TableHead>
                  <TableHead>PLZ</TableHead>
                  <TableHead>Stadt</TableHead>
                  <TableHead>Schuldner#</TableHead>
                  <TableHead>Servicepaket</TableHead>
                  <TableHead className="text-right">Aktionen</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data?.map((patient) => {
                  const isEditing = editingId === patient.id;
                  return (
                    <TableRow key={patient.id}>
                      {(["name", "birthdate", "insurance_number", "care_level", "street_name", "street_number", "postal_code", "city", "debtor_number"] as const).map(
                        (key) => (
                          <TableCell key={key}>
                            {isEditing ? (
                              <Input
                                type={key === "birthdate" ? "date" : "text"}
                                value={(editData[key] as string) ?? ""}
                                onChange={(e) => setEditData((d) => ({ ...d, [key]: e.target.value }))}
                                className="h-8 min-w-28"
                              />
                            ) : (
                              (patient[key] as string) || "-"
                            )}
                          </TableCell>
                        )
                      )}
                      <TableCell>
                        {isEditing ? (
                          <Checkbox
                            checked={!!editData.include_service_packet}
                            onCheckedChange={(checked) =>
                              setEditData((d) => ({ ...d, include_service_packet: !!checked }))
                            }
                          />
                        ) : patient.include_service_packet ? (
                          "Ja"
                        ) : (
                          "Nein"
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {isEditing ? (
                          <div className="flex justify-end gap-1">
                            <Button
                              size="icon-sm"
                              onClick={() => updateMutation.mutate({ id: patient.id, patient: editData })}
                              disabled={updateMutation.isPending}
                            >
                              <Save className="h-4 w-4" />
                            </Button>
                            <Button size="icon-sm" variant="outline" onClick={() => setEditingId(null)}>
                              <X className="h-4 w-4" />
                            </Button>
                            <Button size="icon-sm" variant="destructive" onClick={() => setDeleteTarget(patient)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => startEdit(patient)}>
                            <Pencil className="mr-2 h-3.5 w-3.5" />
                            Bearbeiten
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Dialog open={openDialog} onOpenChange={setOpenDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Neuer Patient</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {FIELD_LABELS.map(({ key, label, type }) => (
              <div key={key} className="flex flex-col gap-1.5">
                <Label htmlFor={`new-${key}`}>{label}</Label>
                <Input
                  id={`new-${key}`}
                  type={type ?? "text"}
                  value={(newPatient[key] as string) ?? ""}
                  onChange={(e) => setNewPatient((p) => ({ ...p, [key]: e.target.value }))}
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpenDialog(false)}>
              Abbrechen
            </Button>
            <Button onClick={handleCreate} disabled={createMutation.isPending}>
              {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Speichern
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
