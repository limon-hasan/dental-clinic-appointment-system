"use client";

import { ClinicShell } from "@/components/ClinicShell";
import { PatientsView } from "@/components/PatientsView";

export default function PatientsPage() {
  return (
    <ClinicShell>
      <PatientsView />
    </ClinicShell>
  );
}
