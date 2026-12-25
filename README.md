# Dental Clinic Appointment System

Full-stack dental clinic scheduling, patient management, and dentist availability portal built for **Global IT Solutions Inc.**

## Live Links
- **Frontend (Vercel):** https://frontend-eight-pi-36.vercel.app
- **Backend API (Render):** https://dental-clinic-appointment-system-fjdi.onrender.com/api
- **Repository:** https://github.com/limon-hasan/dental-clinic-appointment-system

> **Note:** The backend runs on Render's free tier and may take ~30–50 seconds to wake up on the first request after inactivity.

---

## Test / Demo Logins

Seeded with fictional clinic data across both required roles:

| Role | Email | Password | Permissions |
| --- | --- | --- | --- |
| **Receptionist** | `reception@dentalclinic.com` | `Password123!` | Manages patients, dentist working hours, bookings, rescheduling, status updates, and cancellations |
| **Dentist** | `sarah@dentalclinic.com` | `Password123!` | Views only their own schedule and updates status on their own appointments (Fri off) |
| **Dentist** | `tanvir@dentalclinic.com` | `Password123!` | Views only their own schedule and updates status on their own appointments (Sat off) |
| **Dentist** | `nusrat@dentalclinic.com` | `Password123!` | Views only their own schedule and updates status on their own appointments (Sun off) |

---

## Tech Stack
- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS (`frontend/`)
- **Backend:** NestJS v12, TypeScript, Prisma ORM, JWT + Passport (`backend/`)
- **Database:** PostgreSQL (Neon) with Prisma migrations & seed script
- **Testing:** Jest + `ts-jest` (with custom ESM/CJS bridge for NestJS v12)

---

## Key Features Implemented
- **Role-Based Access Control (UI + API):** JWT authentication enforcing Receptionist vs. Dentist permissions at the API layer (dentists cannot query or mutate another dentist's schedule).
- **Patient Directory:** Create, edit, and search patients by name or phone, with past and upcoming appointment history.
- **Dentist Working Hours:** Per-dentist working days, shift start/end times, and daily break windows.
- **Conflict-Free Booking & Rescheduling:** Dynamically calculates available slots in 15-minute steps based on treatment duration (e.g., 20/30/45/60/90 min), excluding past times, breaks, days off, and booked slots.
- **Status Lifecycle & Cancellation:** Enforces `BOOKED -> CHECKED_IN -> COMPLETED`, plus `BOOKED -> CANCELLED` (requires reason >= 3 chars and immediately frees the slot) or `BOOKED -> NO_SHOW`.
- **Schedule Views & Responsive UI:** Day view (one column per dentist, colour-coded by status), weekly overview, loading/empty states, mobile-friendly layout, and toast + inline error feedback with automatic slot refresh on `409 Conflict`.

---

## Setup Steps

### Prerequisites
- Node.js 20+
- PostgreSQL database (local or Neon)

### 1. Backend (`backend/`)
```bash
cd backend
npm install
```

Create a `.env` file in `backend/`:
```env
DATABASE_URL="postgresql://..."
DIRECT_URL="postgresql://..."
JWT_SECRET="your-secret-key"
JWT_EXPIRES_IN="1d"
PORT=4000
FRONTEND_URL="http://localhost:3000"
```

Run migrations, seed fictional data, and start the API:
```bash
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npm run build
npm run start:prod
```
*(For local development with hot reload, run `npm run start:dev`.)*

### 2. Frontend (`frontend/`)
```bash
cd frontend
npm install
```

Create a `.env.local` file in `frontend/`:
```env
NEXT_PUBLIC_API_URL="http://localhost:4000/api"
```

Start the frontend:
```bash
npm run dev
```
Open http://localhost:3000 and sign in with any demo account above.

---

## Running Automated Tests

```bash
cd backend
npm test
```

**Test Coverage (2 suites, 9/9 passing):**
1. Rejects overlapping bookings (e.g., `10:15` against `10:00-10:30`) with `409 Conflict` and accepts back-to-back bookings (`10:30`).
2. Concurrent booking race condition: two simultaneous requests for the same slot create **exactly one** appointment.
3. Dentist isolation: refuses a dentist querying or updating another dentist's schedule (`403 Forbidden`).
4. Rejects past-time bookings and bookings on a dentist's day off (`400 Bad Request`).
5. Rejects bookings outside working hours or crossing the lunch break (`400 Bad Request`).
6. Enforces strict status transitions (`BOOKED -> CHECKED_IN -> COMPLETED`; blocks skipping steps or editing terminal states).
7. Enforces mandatory cancellation reason and immediately frees the cancelled slot for re-booking.
8. Returns only conflict-free, break-free available slots matching the requested treatment duration.
9. Application root controller smoke test (`app.controller.spec.ts`).

---

## Database Design & Main Decisions

### Schema Design
Uses 6 normalized Prisma models matching the clinic domain:
- **`User` & `Dentist`:** Separated so Receptionists and Dentists share a single authentication table (`email`, `passwordHash`, `role`), while dentist-only attributes (`specialization`, `phone`, `colorCode`, `workingHours`) remain normalized on `Dentist` with a 1-to-1 link.
- **`WorkingHours`:** Composite unique key on `(dentistId, dayOfWeek)` with `isWorking`, `startTime`, `endTime`, `breakStart`, and `breakEnd` so each dentist has an independent 7-day schedule.
- **`Patient` & `Treatment`:** `Treatment` stores `durationMinutes` and `price`, serving as the single source of truth for computing `endTime` on the server (clients never submit `endTime`).
- **`Appointment`:** Stores `startTime` and `endTime` in UTC, `status` enum, `notes`, `cancellationReason`, and `cancelledAt`.

### Key Architectural Decisions
- **Concurrency Safety (`SELECT ... FOR UPDATE`):** Inside Prisma `$transaction` blocks, `create` and `update` acquire a PostgreSQL row-level lock on the target `Dentist` row before validating conflicts (`startTime < newEndTime AND endTime > newStartTime` for active statuses `BOOKED`, `CHECKED_IN`, `COMPLETED`). `updateStatus` locks the `Appointment` row to prevent concurrent status/cancel races.
- **Clear Conflict Feedback:** Overlap rejections return HTTP `409 Conflict` with the exact conflicting time window in clinic time (Asia/Dhaka UTC+6). The frontend displays both a toast notification and an inline alert, then automatically refreshes available slots.
- **Timezone Consistency:** All clinic schedules and slot calculations use deterministic Asia/Dhaka (`UTC+6`) conversion helpers while storing timestamps in UTC in PostgreSQL.
- **NestJS v12 + Jest Compatibility:** Added a lightweight `ts-jest` wrapper (`backend/jest-ts-transformer.cjs`) to transpile NestJS v12 ESM modules and `import.meta.url` cleanly under Jest without requiring extra CLI flags.
- **Deployment Split:** Next.js frontend deployed on Vercel; NestJS API deployed on Render connected to Neon PostgreSQL.

---

## Unfinished / Known Notes
- **Optional Bonus:** Weekly schedule view is included; drag-and-drop rescheduling was intentionally deferred in favour of modal-based rescheduling with live slot availability checks.
- **Hosting Cold Start:** Free-tier Render spins down after inactivity (~30–50s wake-up delay on the first API call).
