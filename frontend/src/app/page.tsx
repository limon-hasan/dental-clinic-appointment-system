'use client';

import { ClinicShell } from '@/components/ClinicShell';
import { ScheduleView } from '@/components/ScheduleView';

export default function HomePage() {
  return (
    <ClinicShell>
      <ScheduleView />
    </ClinicShell>
  );
}
