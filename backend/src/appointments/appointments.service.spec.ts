import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
} from '@nestjs/common';
import { AppointmentStatus, Role } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { PrismaService } from '../prisma/prisma.service';
import { AppointmentsService } from './appointments.service';
import { dhakaDateTimeToUtc } from './utils/clinic-time.util';

interface StoredAppointment {
    id: string;
    patientId: string;
    dentistId: string;
    treatmentId: string;
    startTime: Date;
    endTime: Date;
    status: AppointmentStatus;
    notes: string | null;
    cancellationReason: string | null;
    cancelledAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
}

interface StoredWorkingHour {
    dentistId: string;
    dayOfWeek: number;
    isWorking: boolean;
    startTime: string;
    endTime: string;
    breakStart: string | null;
    breakEnd: string | null;
}

// যেকোনো নির্দিষ্ট বারের (0=Sun ... 6=Sat) জন্য অন্তত ৭ দিন পরের একটি ভবিষ্যৎ তারিখ দেয়
function getFutureDateForDayOfWeek(targetDayOfWeek: number): string {
    const now = new Date();
    const d = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 7),
    );
    while (d.getUTCDay() !== targetDayOfWeek) {
        d.setUTCDate(d.getUTCDate() + 1);
    }
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

function createFakePrisma() {
    const dentists = [
        {
            id: 'dentist-a',
            specialization: 'General Dentistry',
            colorCode: '#2563EB',
            user: { name: 'Dr. A' },
        },
        {
            id: 'dentist-b',
            specialization: 'Endodontics',
            colorCode: '#10B981',
            user: { name: 'Dr. B' },
        },
    ];

    const patients = [
        {
            id: 'patient-1',
            name: 'Patient One',
            phone: '01812-000001',
            email: 'p1@example.com',
        },
        {
            id: 'patient-2',
            name: 'Patient Two',
            phone: '01812-000002',
            email: 'p2@example.com',
        },
    ];

    const treatments = [
        {
            id: 'treat-30',
            name: 'Teeth Cleaning',
            durationMinutes: 30,
            price: 1500,
        },
        {
            id: 'treat-90',
            name: 'Root Canal',
            durationMinutes: 90,
            price: 7500,
        },
    ];

    // Dr. A ও Dr. B: রবিবার-বৃহস্পতিবার ও শনিবার 09:00-17:00 (ব্রেক 13:00-14:00), শুক্রবার (5) ছুটি
    const workingHours: StoredWorkingHour[] = [];
    for (const dentist of dentists) {
        for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek++) {
            workingHours.push({
                dentistId: dentist.id,
                dayOfWeek,
                isWorking: dayOfWeek !== 5,
                startTime: '09:00',
                endTime: '17:00',
                breakStart: dayOfWeek !== 5 ? '13:00' : null,
                breakEnd: dayOfWeek !== 5 ? '14:00' : null,
            });
        }
    }

    const appointments: StoredAppointment[] = [];
    let seq = 1;

    // PostgreSQL SELECT ... FOR UPDATE রো-লেভেল লক সিমুলেশন
    const lockedIds = new Set<string>();
    const lockQueues = new Map<string, Array<() => void>>();

    async function acquireRowLock(dentistId: string): Promise<void> {
        if (!lockedIds.has(dentistId)) {
            lockedIds.add(dentistId);
            return;
        }
        await new Promise<void>((resolve) => {
            const q = lockQueues.get(dentistId) ?? [];
            q.push(resolve);
            lockQueues.set(dentistId, q);
        });
    }

    function releaseRowLock(dentistId: string): void {
        const q = lockQueues.get(dentistId);
        if (q && q.length > 0) {
            const next = q.shift()!;
            next();
        } else {
            lockedIds.delete(dentistId);
        }
    }

    function hydrate(appt: StoredAppointment) {
        const patient = patients.find((p) => p.id === appt.patientId)!;
        const treatment = treatments.find((t) => t.id === appt.treatmentId)!;
        const dentist = dentists.find((d) => d.id === appt.dentistId)!;
        return {
            ...appt,
            patient,
            treatment,
            dentist,
        };
    }

    function filterAppointments(where: Record<string, any> = {}) {
        return appointments.filter((appt) => {
            if (where.dentistId && appt.dentistId !== where.dentistId) {
                return false;
            }
            if (where.patientId && appt.patientId !== where.patientId) {
                return false;
            }
            if (where.id?.not && appt.id === where.id.not) {
                return false;
            }
            if (where.status) {
                if (typeof where.status === 'string') {
                    if (appt.status !== where.status) return false;
                } else if (
                    Array.isArray(where.status.in) &&
                    !where.status.in.includes(appt.status)
                ) {
                    return false;
                }
            }
            if (where.startTime) {
                if (
                    where.startTime.lt &&
                    !(appt.startTime < where.startTime.lt)
                ) {
                    return false;
                }
                if (
                    where.startTime.gte &&
                    !(appt.startTime >= where.startTime.gte)
                ) {
                    return false;
                }
                if (
                    where.startTime.lte &&
                    !(appt.startTime <= where.startTime.lte)
                ) {
                    return false;
                }
            }
            if (where.endTime) {
                if (where.endTime.gt && !(appt.endTime > where.endTime.gt)) {
                    return false;
                }
            }
            return true;
        });
    }

    function buildClient(heldLocks?: string[]) {
        return {
            $queryRaw: async (
                strings: TemplateStringsArray,
                entityId: string,
            ) => {
                const sql = strings.join(' ');
                if (heldLocks) {
                    await acquireRowLock(entityId);
                    heldLocks.push(entityId);
                }
                if (sql.includes('"Appointment"')) {
                    return appointments.some((a) => a.id === entityId)
                        ? [{ id: entityId }]
                        : [];
                }
                return dentists.some((d) => d.id === entityId)
                    ? [{ id: entityId }]
                    : [];
            },

            dentist: {
                findUnique: async ({ where, include }: any) => {
                    const dentist = dentists.find((d) => d.id === where.id);
                    if (!dentist) return null;
                    if (include?.workingHours) {
                        const dayOfWeek =
                            include.workingHours.where?.dayOfWeek;
                        return {
                            ...dentist,
                            workingHours: workingHours.filter(
                                (w) =>
                                    w.dentistId === dentist.id &&
                                    (dayOfWeek === undefined ||
                                        w.dayOfWeek === dayOfWeek),
                            ),
                        };
                    }
                    return dentist;
                },
            },
            patient: {
                findUnique: async ({ where }: any) =>
                    patients.find((p) => p.id === where.id) ?? null,
            },
            treatment: {
                findUnique: async ({ where }: any) =>
                    treatments.find((t) => t.id === where.id) ?? null,
            },
            workingHours: {
                findUnique: async ({ where }: any) => {
                    const { dentistId, dayOfWeek } = where.dentistId_dayOfWeek;
                    return (
                        workingHours.find(
                            (w) =>
                                w.dentistId === dentistId &&
                                w.dayOfWeek === dayOfWeek,
                        ) ?? null
                    );
                },
            },
            appointment: {
                findFirst: async ({ where }: any) => {
                    // ইচ্ছাকৃত ক্ষুদ্র অ্যাসিঙ্ক বিলম্ব, যাতে কনকারেন্সি লক ছাড়া রেস কন্ডিশন ধরা পড়ে
                    await new Promise((r) => setTimeout(r, 10));
                    const found = filterAppointments(where)[0];
                    return found
                        ? {
                            id: found.id,
                            startTime: found.startTime,
                            endTime: found.endTime,
                        }
                        : null;
                },

                findMany: async ({ where }: any) => {
                    return filterAppointments(where)
                        .sort(
                            (a, b) =>
                                a.startTime.getTime() - b.startTime.getTime(),
                        )
                        .map(hydrate);
                },
                findUnique: async ({ where }: any) => {
                    const found = appointments.find((a) => a.id === where.id);
                    return found ? hydrate(found) : null;
                },
                create: async ({ data }: any) => {
                    const now = new Date();
                    const created: StoredAppointment = {
                        id: `appt-${seq++}`,
                        patientId: data.patientId,
                        dentistId: data.dentistId,
                        treatmentId: data.treatmentId,
                        startTime: data.startTime,
                        endTime: data.endTime,
                        status: data.status,
                        notes: data.notes ?? null,
                        cancellationReason: null,
                        cancelledAt: null,
                        createdAt: now,
                        updatedAt: now,
                    };
                    appointments.push(created);
                    return hydrate(created);
                },
                update: async ({ where, data }: any) => {
                    const existing = appointments.find(
                        (a) => a.id === where.id,
                    );
                    if (!existing) {
                        throw new Error('Appointment not found');
                    }
                    Object.assign(existing, data, { updatedAt: new Date() });
                    return hydrate(existing);
                },
            },
        };
    }

    const rootClient = {
        ...buildClient(),
        $transaction: async <T>(
            callback: (tx: any) => Promise<T>,
        ): Promise<T> => {
            const heldLocks: string[] = [];
            const tx = buildClient(heldLocks);
            try {
                return await callback(tx);
            } finally {
                while (heldLocks.length > 0) {
                    releaseRowLock(heldLocks.pop()!);
                }
            }
        },
    };

    return {
        prisma: rootClient as unknown as PrismaService,
        appointments,
    };
}

describe('AppointmentsService — Business Rules & Concurrency', () => {
    let service: AppointmentsService;
    let appointmentsStore: StoredAppointment[];

    // ভবিষ্যতের একটি মঙ্গলবার (ওয়ার্কিং ডে) ও শুক্রবার (ছুটির দিন)
    const workingDate = getFutureDateForDayOfWeek(2);
    const fridayOffDate = getFutureDateForDayOfWeek(5);

    const receptionistUser: AuthenticatedUser = {
        id: 'user-rec',
        name: 'Farhana Akter',
        email: 'reception@dentalclinic.com',
        role: Role.RECEPTIONIST,
        dentistId: null,
    };

    const dentistAUser: AuthenticatedUser = {
        id: 'user-a',
        name: 'Dr. A',
        email: 'dra@dentalclinic.com',
        role: Role.DENTIST,
        dentistId: 'dentist-a',
    };

    const dentistBUser: AuthenticatedUser = {
        id: 'user-b',
        name: 'Dr. B',
        email: 'drb@dentalclinic.com',
        role: Role.DENTIST,
        dentistId: 'dentist-b',
    };

    beforeEach(() => {
        const fake = createFakePrisma();
        service = new AppointmentsService(fake.prisma);
        appointmentsStore = fake.appointments;
    });

    it('1. rejects overlapping booking at 10:15 when 10:00–10:30 is booked, and accepts back-to-back at 10:30', async () => {
        const start1000 = dhakaDateTimeToUtc(workingDate, 10 * 60);
        const start1015 = dhakaDateTimeToUtc(workingDate, 10 * 60 + 15);
        const start1030 = dhakaDateTimeToUtc(workingDate, 10 * 60 + 30);

        await service.create({
            patientId: 'patient-1',
            dentistId: 'dentist-a',
            treatmentId: 'treat-30',
            startTime: start1000.toISOString(),
        });

        await expect(
            service.create({
                patientId: 'patient-2',
                dentistId: 'dentist-a',
                treatmentId: 'treat-30',
                startTime: start1015.toISOString(),
            }),
        ).rejects.toThrow(ConflictException);

        const backToBack = await service.create({
            patientId: 'patient-2',
            dentistId: 'dentist-a',
            treatmentId: 'treat-30',
            startTime: start1030.toISOString(),
        });

        expect(backToBack.status).toBe(AppointmentStatus.BOOKED);
        expect(appointmentsStore).toHaveLength(2);
    });

    it('2. allows exactly ONE appointment when two simultaneous requests target the same slot', async () => {
        const start1100 = dhakaDateTimeToUtc(workingDate, 11 * 60).toISOString();

        const results = await Promise.allSettled([
            service.create({
                patientId: 'patient-1',
                dentistId: 'dentist-a',
                treatmentId: 'treat-30',
                startTime: start1100,
            }),
            service.create({
                patientId: 'patient-2',
                dentistId: 'dentist-a',
                treatmentId: 'treat-30',
                startTime: start1100,
            }),
        ]);

        const succeeded = results.filter((r) => r.status === 'fulfilled');
        const rejected = results.filter((r) => r.status === 'rejected');

        expect(succeeded).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
            ConflictException,
        );
        expect(appointmentsStore).toHaveLength(1);
    });

    it('3. refuses a dentist requesting another dentist’s schedule or updating another dentist’s appointment', async () => {
        const start1000 = dhakaDateTimeToUtc(workingDate, 10 * 60).toISOString();
        const drBAppt = await service.create({
            patientId: 'patient-1',
            dentistId: 'dentist-b',
            treatmentId: 'treat-30',
            startTime: start1000,
        });

        // Dr. A tries to query Dr. B's schedule
        await expect(
            service.findAll(
                { date: workingDate, dentistId: 'dentist-b' },
                dentistAUser,
            ),
        ).rejects.toThrow(ForbiddenException);

        // Dr. A tries to inspect Dr. B's single appointment
        await expect(service.findOne(drBAppt.id, dentistAUser)).rejects.toThrow(
            ForbiddenException,
        );

        // Dr. A tries to update status on Dr. B's appointment
        await expect(
            service.updateStatus(
                drBAppt.id,
                { status: AppointmentStatus.CHECKED_IN },
                dentistAUser,
            ),
        ).rejects.toThrow(ForbiddenException);

        // Dr. B can view their own schedule without error
        const ownSchedule = await service.findAll(
            { date: workingDate, dentistId: 'dentist-b' },
            dentistBUser,
        );
        expect(ownSchedule).toHaveLength(1);
    });

    it('4. rejects bookings in the past and bookings on a dentist’s day off', async () => {
        const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
        await expect(
            service.create({
                patientId: 'patient-1',
                dentistId: 'dentist-a',
                treatmentId: 'treat-30',
                startTime: pastDate.toISOString(),
            }),
        ).rejects.toThrow(BadRequestException);

        const friday1000 = dhakaDateTimeToUtc(
            fridayOffDate,
            10 * 60,
        ).toISOString();
        await expect(
            service.create({
                patientId: 'patient-1',
                dentistId: 'dentist-a',
                treatmentId: 'treat-30',
                startTime: friday1000,
            }),
        ).rejects.toThrow(BadRequestException);
    });

    it('5. rejects bookings outside working hours or crossing the lunch break', async () => {
        // Working hours are 09:00–17:00; 90 min treatment at 16:00 ends at 17:30 -> rejected
        const outsideEnd = dhakaDateTimeToUtc(
            workingDate,
            16 * 60,
        ).toISOString();
        await expect(
            service.create({
                patientId: 'patient-1',
                dentistId: 'dentist-a',
                treatmentId: 'treat-90',
                startTime: outsideEnd,
            }),
        ).rejects.toThrow(BadRequestException);

        // Break is 13:00–14:00; 30 min treatment at 12:45 crosses into break (12:45–13:15) -> rejected
        const crossesBreak = dhakaDateTimeToUtc(
            workingDate,
            12 * 60 + 45,
        ).toISOString();
        await expect(
            service.create({
                patientId: 'patient-1',
                dentistId: 'dentist-a',
                treatmentId: 'treat-30',
                startTime: crossesBreak,
            }),
        ).rejects.toThrow(BadRequestException);
    });

    it('6. enforces strict status order: BOOKED -> CHECKED_IN -> COMPLETED', async () => {
        const start1000 = dhakaDateTimeToUtc(workingDate, 10 * 60).toISOString();
        const appt = await service.create({
            patientId: 'patient-1',
            dentistId: 'dentist-a',
            treatmentId: 'treat-30',
            startTime: start1000,
        });

        // Skipping directly from BOOKED to COMPLETED is rejected
        await expect(
            service.updateStatus(
                appt.id,
                { status: AppointmentStatus.COMPLETED },
                dentistAUser,
            ),
        ).rejects.toThrow(BadRequestException);

        // BOOKED -> CHECKED_IN succeeds
        const checkedIn = await service.updateStatus(
            appt.id,
            { status: AppointmentStatus.CHECKED_IN },
            dentistAUser,
        );
        expect(checkedIn.status).toBe(AppointmentStatus.CHECKED_IN);

        // CHECKED_IN -> CANCELLED is rejected (only BOOKED can be cancelled)
        await expect(
            service.updateStatus(
                appt.id,
                {
                    status: AppointmentStatus.CANCELLED,
                    cancellationReason: 'Too late',
                },
                receptionistUser,
            ),
        ).rejects.toThrow(BadRequestException);

        // CHECKED_IN -> COMPLETED succeeds
        const completed = await service.updateStatus(
            appt.id,
            { status: AppointmentStatus.COMPLETED },
            dentistAUser,
        );
        expect(completed.status).toBe(AppointmentStatus.COMPLETED);

        // COMPLETED is terminal
        await expect(
            service.updateStatus(
                appt.id,
                { status: AppointmentStatus.NO_SHOW },
                receptionistUser,
            ),
        ).rejects.toThrow(BadRequestException);
    });

    it('7. requires a cancellation reason and immediately frees the slot for re-booking', async () => {
        const start1000 = dhakaDateTimeToUtc(workingDate, 10 * 60).toISOString();
        const appt = await service.create({
            patientId: 'patient-1',
            dentistId: 'dentist-a',
            treatmentId: 'treat-30',
            startTime: start1000,
        });

        // Missing cancellation reason is rejected
        await expect(
            service.updateStatus(
                appt.id,
                { status: AppointmentStatus.CANCELLED },
                receptionistUser,
            ),
        ).rejects.toThrow(BadRequestException);

        // Cancelling with a valid reason succeeds
        const cancelled = await service.updateStatus(
            appt.id,
            {
                status: AppointmentStatus.CANCELLED,
                cancellationReason: 'Patient unable to attend',
            },
            receptionistUser,
        );
        expect(cancelled.status).toBe(AppointmentStatus.CANCELLED);
        expect(cancelled.cancellationReason).toBe('Patient unable to attend');

        // Same 10:00–10:30 slot can now be booked by another patient
        const rebooked = await service.create({
            patientId: 'patient-2',
            dentistId: 'dentist-a',
            treatmentId: 'treat-30',
            startTime: start1000,
        });
        expect(rebooked.status).toBe(AppointmentStatus.BOOKED);
    });

    it('8. returns only conflict-free, break-free available slots for the requested treatment duration', async () => {
        const start1000 = dhakaDateTimeToUtc(workingDate, 10 * 60).toISOString();
        await service.create({
            patientId: 'patient-1',
            dentistId: 'dentist-a',
            treatmentId: 'treat-30',
            startTime: start1000,
        });

        const res = await service.getAvailableSlots({
            dentistId: 'dentist-a',
            treatmentId: 'treat-30',
            date: workingDate,
        });

        const labels = res.slots.map((s) => s.startLabel);

        // 09:45 (ends 10:15), 10:00 (ends 10:30), 10:15 (ends 10:45) overlap 10:00-10:30
        expect(labels).not.toContain('09:45');
        expect(labels).not.toContain('10:00');
        expect(labels).not.toContain('10:15');

        // 09:30 (ends 10:00) and 10:30 (ends 11:00) are free
        expect(labels).toContain('09:30');
        expect(labels).toContain('10:30');

        // 12:45–13:45 cross the 13:00–14:00 lunch break
        expect(labels).not.toContain('12:45');
        expect(labels).not.toContain('13:00');
        expect(labels).toContain('14:00');
    });
});
