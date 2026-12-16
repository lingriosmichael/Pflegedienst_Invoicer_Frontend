"use client";

import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

interface ProcessingModalProps {
  open: boolean;
  title: string;
  message: string;
}

export function ProcessingModal({ open, title, message }: ProcessingModalProps) {
  return (
    <Dialog open={open}>
      <DialogContent showCloseButton={false} className="sm:max-w-sm">
        <DialogTitle className="text-center">{title}</DialogTitle>
        <div className="flex min-h-[160px] flex-col items-center justify-center gap-3 py-4">
          <Loader2 className="size-6 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
          <p className="text-center text-body" role="status">{message}</p>
          <p className="text-center text-table text-text-secondary">
            Bitte warten Sie, bis der Vorgang abgeschlossen ist.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
