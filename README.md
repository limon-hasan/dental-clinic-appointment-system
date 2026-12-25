# Dental Clinic Appointment System

Full-stack scheduling and appointment portal built for Global IT Solutions Inc.

## Live Links
- **Frontend (Vercel):** https://frontend-eight-pi-36.vercel.app
- **Backend API (Render):** https://dental-clinic-appointment-system-fjdi.onrender.com/api
- **Repository:** https://github.com/limon-hasan/dental-clinic-appointment-system

## Tech Stack
- **Frontend:** Next.js, TypeScript, Tailwind CSS (`frontend/`)
- **Backend:** NestJS, TypeScript, Prisma ORM (`backend/`)
- **Database:** PostgreSQL (Neon) with migrations

## Test / Demo Logins
- **Receptionist:** `reception@dentalclinic.com` (manages patients, working hours, bookings, rescheduling, cancellations)
- **Dentist:** `sarah@dentalclinic.com` / `tanvir@dentalclinic.com` (views own schedule and updates own appointment status)

## Setup Steps
### Backend
1. `cd backend`
2. Configure `.env` (`DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `PORT`, `FRONTEND_URL`)
3. `npm install && npx prisma generate && npx prisma migrate deploy`
4. `npm run build && npm run start:prod`

### Frontend
1. `cd frontend`
2. Configure `.env.local` (`NEXT_PUBLIC_API_URL=http://localhost:4000/api`)
3. `npm install && npm run dev`

## Database Design & Main Decisions
- Normalized relational schema via Prisma (`Users`, `Dentists`, `WorkingHours`, `Patients`, `Treatments`, `Appointments` / clinic equivalents) with migrations.
- **Deployment split:** Frontend on Vercel for native Next.js hosting; Backend on Render for persistent Node/NestJS execution against Neon PostgreSQL.
- **Server-side enforcement:** Role checks, treatment-duration slot calculation, working-hours/break/past-time validation, strict status transitions (`booked` -> `checked in` -> `completed`, or `cancelled`/`no-show`), and concurrency-safe booking guards.

## Unfinished / Known Issues
- Automated test runner (`Jest` + NestJS ESM config) is currently blocked/pending finalization; business rules were hardened in code and verified manually via UI/API checks.
- Free Render instance may take ~30–50 seconds to wake on initial cold start.
