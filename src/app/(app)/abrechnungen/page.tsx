"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

export default function AbrechnungenPage() {
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Privatrechnungen (KI)</CardTitle>
          <Link href="/abrechnungen/neu/upload" className={buttonVariants()}>
            <Plus className="mr-2 h-4 w-4" />
            Neue Abrechnung
          </Link>
        </CardHeader>
      </Card>
    </div>
  );
}
