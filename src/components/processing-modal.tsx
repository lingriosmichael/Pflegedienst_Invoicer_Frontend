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
        <DialogTitle className="text-center text-primary">{title}</DialogTitle>
        <div className="flex min-h-[160px] flex-col items-center justify-center gap-3 py-4">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
          <p className="text-center text-sm">{message}</p>
          <p className="text-center text-xs text-muted-foreground">
            Bitte warten Sie, bis der Prozess abgeschlossen ist...
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
