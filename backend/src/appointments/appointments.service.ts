import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import {
    AvailableSlotsQueryDto,
    ListAppointmentsQueryDto,
} from './dto/appointment-query.dto';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import {
    UpdateAppointmentDto,
    UpdateAppointmentStatusDto,
} from './dto/update-appointment.dto';
import {
    dhakaDateStringToUtcRange,
    dhakaDateTimeToUtc,
    formatMinutesToTime,
    getDhakaDateParts,
    parseTimeToMinutes,
    rangesOverlap,
} from './utils/clinic-time.util';

// যে স্ট্যাটাসগুলো একটি টাইম স্লট দখল করে রাখে (CANCELLED ও NO_SHOW স্লট ছেড়ে দেয়)
export const ACTIVE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
    AppointmentStatus.BOOKED,
    AppointmentStatus.CHECKED_IN,
    AppointmentStatus.COMPLETED,
];

// স্ট্রিক্ট স্ট্যাটাস ট্রানজিশন:
// BOOKED -> CHECKED_IN -> COMPLETED, এবং শুধু BOOKED থেকে CANCELLED বা NO_SHOW
const ALLOWED_STATUS_TRANSITIONS: Record<
    AppointmentStatus,
    AppointmentStatus[]
> = {
    [AppointmentStatus.BOOKED]: [
        AppointmentStatus.CHECKED_IN,
        AppointmentStatus.CANCELLED,
        AppointmentStatus.NO_SHOW,
    ],
    [AppointmentStatus.CHECKED_IN]: [AppointmentStatus.COMPLETED],
    [AppointmentStatus.COMPLETED]: [],
    [AppointmentStatus.CANCELLED]: [],
    [AppointmentStatus.NO_SHOW]: [],
};

const SLOT_STEP_MINUTES = 15;

interface AppointmentWithRelations {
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
    patient: {
        id: string;
        name: string;
        phone: string;
        email: string | null;
    };
    treatment: {
        id: string;
        name: string;
        durationMinutes: number;
        price: number | null;
    };
    dentist: {
        id: string;
        specialization: string;
        colorCode: string;
        user: {
            name: string;
        };
    };
}

@Injectable()
export class AppointmentsService {
    constructor(private prisma: PrismaService) { }

    private readonly appointmentInclude = {
        patient: {
            select: {
                id: true,
                name: true,
                phone: true,
                email: true,
            },
        },
        treatment: {
            select: {
                id: true,
                name: true,
                durationMinutes: true,
                price: true,
            },
        },
        dentist: {
            select: {
                id: true,
                specialization: true,
                colorCode: true,
                user: {
                    select: {
                        name: true,
                    },
                },
            },
        },
    } as const satisfies Prisma.AppointmentInclude;

    protected formatAppointment(appt: AppointmentWithRelations) {
        return {
            id: appt.id,
            patientId: appt.patientId,
            dentistId: appt.dentistId,
            treatmentId: appt.treatmentId,
            startTime: appt.startTime,
            endTime: appt.endTime,
            status: appt.status,
            notes: appt.notes,
            cancellationReason: appt.cancellationReason,
            cancelledAt: appt.cancelledAt,
            createdAt: appt.createdAt,
            updatedAt: appt.updatedAt,
            patient: appt.patient,
            treatment: appt.treatment,
            dentist: {
                id: appt.dentist.id,
                name: appt.dentist.user.name,
                specialization: appt.dentist.specialization,
                colorCode: appt.dentist.colorCode,
            },
        };
    }

    // ট্রানজ্যাকশনের ভেতরে ডেন্টিস্ট লক করার পর সব বিজনেস রুল ও ওভারল্যাপ চেক করার হেল্পার
    private async validateSlotAndCheckConflict(
        tx: Prisma.TransactionClient,
        params: {
            dentistId: string;
            patientId: string;
            startTime: Date;
            durationMinutes: number;
            excludeAppointmentId?: string;
        },
    ): Promise<Date> {
        const {
            dentistId,
            patientId,
            startTime,
            durationMinutes,
            excludeAppointmentId,
        } = params;

        if (Number.isNaN(startTime.getTime())) {
            throw new BadRequestException('Invalid startTime provided');
        }

        if (startTime.getTime() < Date.now()) {
            throw new BadRequestException(
                'Cannot schedule an appointment in the past',
            );
        }

        const endTime = new Date(
            startTime.getTime() + durationMinutes * 60 * 1000,
        );

        const startParts = getDhakaDateParts(startTime);
        const endParts = getDhakaDateParts(endTime);

        if (startParts.dateString !== endParts.dateString) {
            throw new BadRequestException(
                'Appointment must start and end on the same clinic day',
            );
        }

        // ১. ডেন্টিস্টের ওই বারের ওয়ার্কিং আওয়ার ও ব্রেক চেক
        const daySchedule = await tx.workingHours.findUnique({
            where: {
                dentistId_dayOfWeek: {
                    dentistId,
                    dayOfWeek: startParts.dayOfWeek,
                },
            },
        });

        if (!daySchedule || !daySchedule.isWorking) {
            throw new BadRequestException('Dentist is not working on this day');
        }

        const startMin = startParts.minutesFromMidnight;
        const endMin = endParts.minutesFromMidnight;
        const workStartMin = parseTimeToMinutes(daySchedule.startTime);
        const workEndMin = parseTimeToMinutes(daySchedule.endTime);

        if (startMin < workStartMin || endMin > workEndMin) {
            throw new BadRequestException(
                `Selected time is outside dentist working hours (${daySchedule.startTime} - ${daySchedule.endTime})`,
            );
        }

        if (daySchedule.breakStart && daySchedule.breakEnd) {
            const breakStartMin = parseTimeToMinutes(daySchedule.breakStart);
            const breakEndMin = parseTimeToMinutes(daySchedule.breakEnd);

            if (rangesOverlap(startMin, endMin, breakStartMin, breakEndMin)) {
                throw new BadRequestException(
                    `Selected time overlaps with dentist break (${daySchedule.breakStart} - ${daySchedule.breakEnd})`,
                );
            }
        }

        // ২. একই ডেন্টিস্টের অন্য কোনো সক্রিয় অ্যাপয়েন্টমেন্টের সাথে ওভারল্যাপ চেক
        const dentistConflict = await tx.appointment.findFirst({
            where: {
                dentistId,
                status: { in: ACTIVE_APPOINTMENT_STATUSES },
                ...(excludeAppointmentId
                    ? { id: { not: excludeAppointmentId } }
                    : {}),
                startTime: { lt: endTime },
                endTime: { gt: startTime },
            },
            select: {
                id: true,
                startTime: true,
                endTime: true,
            },
        });

        if (dentistConflict) {
            const conflictStart = formatMinutesToTime(
                getDhakaDateParts(dentistConflict.startTime).minutesFromMidnight,
            );
            const conflictEnd = formatMinutesToTime(
                getDhakaDateParts(dentistConflict.endTime).minutesFromMidnight,
            );

            throw new ConflictException(
                `This dentist already has an appointment from ${conflictStart} to ${conflictEnd}. Please choose another time slot.`,
            );
        }

        // ৩. একই রোগীর একই সময়ে অন্য অ্যাপয়েন্টমেন্ট আছে কি না চেক
        const patientConflict = await tx.appointment.findFirst({
            where: {
                patientId,
                status: { in: ACTIVE_APPOINTMENT_STATUSES },
                ...(excludeAppointmentId
                    ? { id: { not: excludeAppointmentId } }
                    : {}),
                startTime: { lt: endTime },
                endTime: { gt: startTime },
            },
            select: { id: true },
        });

        if (patientConflict) {
            throw new ConflictException(
                'This patient already has an overlapping appointment at this time',
            );
        }

        return endTime;
    }

    async findAll(
        query: ListAppointmentsQueryDto,
        currentUser: AuthenticatedUser,
    ) {
        const where: Prisma.AppointmentWhereInput = {};

        if (currentUser.role === Role.DENTIST) {
            if (!currentUser.dentistId) {
                throw new ForbiddenException(
                    'Dentist profile not linked to account',
                );
            }
            if (query.dentistId && query.dentistId !== currentUser.dentistId) {
                throw new ForbiddenException(
                    'You are not allowed to view another dentist’s schedule',
                );
            }
            where.dentistId = currentUser.dentistId;
        } else if (query.dentistId) {
            where.dentistId = query.dentistId;
        }

        if (query.status) {
            where.status = query.status;
        }

        if (query.date) {
            const { startUtc, endUtc } = dhakaDateStringToUtcRange(query.date);
            where.startTime = { gte: startUtc, lte: endUtc };
        } else if (query.startDate || query.endDate) {
            if (!query.startDate || !query.endDate) {
                throw new BadRequestException(
                    'Both startDate and endDate must be provided together',
                );
            }
            const start = dhakaDateStringToUtcRange(query.startDate).startUtc;
            const end = dhakaDateStringToUtcRange(query.endDate).endUtc;
            if (start > end) {
                throw new BadRequestException(
                    'startDate must be before or equal to endDate',
                );
            }
            where.startTime = { gte: start, lte: end };
        }

        const appointments = await this.prisma.appointment.findMany({
            where,
            include: this.appointmentInclude,
            orderBy: { startTime: 'asc' },
        });

        return appointments.map((appt) => this.formatAppointment(appt));
    }

    async findOne(id: string, currentUser: AuthenticatedUser) {
        const appointment = await this.prisma.appointment.findUnique({
            where: { id },
            include: this.appointmentInclude,
        });

        if (!appointment) {
            throw new NotFoundException('Appointment not found');
        }

        if (
            currentUser.role === Role.DENTIST &&
            appointment.dentistId !== currentUser.dentistId
        ) {
            throw new ForbiddenException(
                'You can only view your own appointments',
            );
        }

        return this.formatAppointment(appointment);
    }

    async getAvailableSlots(query: AvailableSlotsQueryDto) {
        const { dentistId, treatmentId, date, excludeAppointmentId } = query;
        const { startUtc, endUtc, dayOfWeek } = dhakaDateStringToUtcRange(date);

        const dentist = await this.prisma.dentist.findUnique({
            where: { id: dentistId },
            include: {
                workingHours: {
                    where: { dayOfWeek },
                },
            },
        });
        if (!dentist) {
            throw new NotFoundException('Dentist not found');
        }

        const treatment = await this.prisma.treatment.findUnique({
            where: { id: treatmentId },
        });
        if (!treatment) {
            throw new NotFoundException('Treatment not found');
        }

        const daySchedule = dentist.workingHours[0];
        if (!daySchedule || !daySchedule.isWorking) {
            return {
                date,
                dentistId,
                treatmentId,
                durationMinutes: treatment.durationMinutes,
                isWorking: false,
                workingHours: null,
                slots: [],
            };
        }

        const existingAppointments = await this.prisma.appointment.findMany({
            where: {
                dentistId,
                status: { in: ACTIVE_APPOINTMENT_STATUSES },
                ...(excludeAppointmentId
                    ? { id: { not: excludeAppointmentId } }
                    : {}),
                startTime: { lt: endUtc },
                endTime: { gt: startUtc },
            },
            select: {
                startTime: true,
                endTime: true,
            },
        });

        const workStartMin = parseTimeToMinutes(daySchedule.startTime);
        const workEndMin = parseTimeToMinutes(daySchedule.endTime);
        const breakStartMin = daySchedule.breakStart
            ? parseTimeToMinutes(daySchedule.breakStart)
            : null;
        const breakEndMin = daySchedule.breakEnd
            ? parseTimeToMinutes(daySchedule.breakEnd)
            : null;

        const nowMs = Date.now();
        const slots: {
            startTime: string;
            endTime: string;
            startLabel: string;
            endLabel: string;
        }[] = [];

        for (
            let slotStartMin = workStartMin;
            slotStartMin + treatment.durationMinutes <= workEndMin;
            slotStartMin += SLOT_STEP_MINUTES
        ) {
            const slotEndMin = slotStartMin + treatment.durationMinutes;

            if (
                breakStartMin !== null &&
                breakEndMin !== null &&
                rangesOverlap(
                    slotStartMin,
                    slotEndMin,
                    breakStartMin,
                    breakEndMin,
                )
            ) {
                continue;
            }

            const slotStartUtc = dhakaDateTimeToUtc(date, slotStartMin);
            const slotEndUtc = dhakaDateTimeToUtc(date, slotEndMin);

            if (slotStartUtc.getTime() < nowMs) {
                continue;
            }

            const hasConflict = existingAppointments.some((appt) =>
                rangesOverlap(
                    slotStartUtc.getTime(),
                    slotEndUtc.getTime(),
                    appt.startTime.getTime(),
                    appt.endTime.getTime(),
                ),
            );

            if (!hasConflict) {
                slots.push({
                    startTime: slotStartUtc.toISOString(),
                    endTime: slotEndUtc.toISOString(),
                    startLabel: formatMinutesToTime(slotStartMin),
                    endLabel: formatMinutesToTime(slotEndMin),
                });
            }
        }

        return {
            date,
            dentistId,
            treatmentId,
            durationMinutes: treatment.durationMinutes,
            isWorking: true,
            workingHours: {
                startTime: daySchedule.startTime,
                endTime: daySchedule.endTime,
                breakStart: daySchedule.breakStart,
                breakEnd: daySchedule.breakEnd,
            },
            slots,
        };
    }

    async create(dto: CreateAppointmentDto) {
        const startTime = new Date(dto.startTime);

        const created = await this.prisma.$transaction(
            async (tx) => {
                // ১. PostgreSQL Row-Level Lock: একই সময়ে একই ডেন্টিস্টে ডাবল বুকিং ঠেকাতে
                const lockedDentist = await tx.$queryRaw<{ id: string }[]>`
                    SELECT "id" FROM "Dentist" WHERE "id" = ${dto.dentistId} FOR UPDATE
                `;
                if (lockedDentist.length === 0) {
                    throw new NotFoundException('Dentist not found');
                }

                const patient = await tx.patient.findUnique({
                    where: { id: dto.patientId },
                    select: { id: true },
                });
                if (!patient) {
                    throw new NotFoundException('Patient not found');
                }

                const treatment = await tx.treatment.findUnique({
                    where: { id: dto.treatmentId },
                    select: { id: true, durationMinutes: true },
                });
                if (!treatment) {
                    throw new NotFoundException('Treatment not found');
                }

                const endTime = await this.validateSlotAndCheckConflict(tx, {
                    dentistId: dto.dentistId,
                    patientId: dto.patientId,
                    startTime,
                    durationMinutes: treatment.durationMinutes,
                });

                return tx.appointment.create({
                    data: {
                        patientId: dto.patientId,
                        dentistId: dto.dentistId,
                        treatmentId: dto.treatmentId,
                        startTime,
                        endTime,
                        status: AppointmentStatus.BOOKED,
                        notes: dto.notes ?? null,
                    },
                    include: this.appointmentInclude,
                });
            },
            { timeout: 10000 },
        );

        return this.formatAppointment(created);
    }

    async update(id: string, dto: UpdateAppointmentDto) {
        const updated = await this.prisma.$transaction(
            async (tx) => {
                const existing = await tx.appointment.findUnique({
                    where: { id },
                });
                if (!existing) {
                    throw new NotFoundException('Appointment not found');
                }

                if (existing.status !== AppointmentStatus.BOOKED) {
                    throw new BadRequestException(
                        `Cannot reschedule or edit an appointment with status ${existing.status}`,
                    );
                }

                const targetDentistId = dto.dentistId ?? existing.dentistId;
                const targetTreatmentId =
                    dto.treatmentId ?? existing.treatmentId;
                const targetStartTime = dto.startTime
                    ? new Date(dto.startTime)
                    : existing.startTime;

                const isScheduleChanged =
                    dto.dentistId !== undefined ||
                    dto.treatmentId !== undefined ||
                    dto.startTime !== undefined;

                let targetEndTime = existing.endTime;

                if (isScheduleChanged) {
                    // রিশিডিউল করার সময় টার্গেট ডেন্টিস্টের রো লক করা
                    const lockedDentist = await tx.$queryRaw<{ id: string }[]>`
                        SELECT "id" FROM "Dentist" WHERE "id" = ${targetDentistId} FOR UPDATE
                    `;
                    if (lockedDentist.length === 0) {
                        throw new NotFoundException('Dentist not found');
                    }

                    const treatment = await tx.treatment.findUnique({
                        where: { id: targetTreatmentId },
                        select: { id: true, durationMinutes: true },
                    });
                    if (!treatment) {
                        throw new NotFoundException('Treatment not found');
                    }

                    targetEndTime = await this.validateSlotAndCheckConflict(
                        tx,
                        {
                            dentistId: targetDentistId,
                            patientId: existing.patientId,
                            startTime: targetStartTime,
                            durationMinutes: treatment.durationMinutes,
                            excludeAppointmentId: existing.id,
                        },
                    );
                }

                return tx.appointment.update({
                    where: { id },
                    data: {
                        dentistId: targetDentistId,
                        treatmentId: targetTreatmentId,
                        startTime: targetStartTime,
                        endTime: targetEndTime,
                        ...(dto.notes !== undefined && { notes: dto.notes }),
                    },
                    include: this.appointmentInclude,
                });
            },
            { timeout: 10000 },
        );

        return this.formatAppointment(updated);
    }

    async updateStatus(
        id: string,
        dto: UpdateAppointmentStatusDto,
        currentUser: AuthenticatedUser,
    ) {
        const updated = await this.prisma.$transaction(
            async (tx) => {
                // একই অ্যাপয়েন্টমেন্টে একসাথে ২টি স্ট্যাটাস আপডেট/ক্যান্সেল ঠেকাতে রো লক
                const locked = await tx.$queryRaw<{ id: string }[]>`
                    SELECT "id" FROM "Appointment" WHERE "id" = ${id} FOR UPDATE
                `;

                if (locked.length === 0) {
                    throw new NotFoundException('Appointment not found');
                }

                const existing = await tx.appointment.findUnique({
                    where: { id },
                });

                if (!existing) {
                    throw new NotFoundException('Appointment not found');
                }

                // একজন ডেন্টিস্ট শুধু নিজের অ্যাপয়েন্টমেন্টের স্ট্যাটাসই আপডেট করতে পারবে
                if (
                    currentUser.role === Role.DENTIST &&
                    existing.dentistId !== currentUser.dentistId
                ) {
                    throw new ForbiddenException(
                        'You can only update status for your own appointments',
                    );
                }

                if (existing.status === dto.status) {
                    throw new BadRequestException(
                        `Appointment is already marked as ${dto.status}`,
                    );
                }

                const allowedNext = ALLOWED_STATUS_TRANSITIONS[existing.status];
                if (!allowedNext.includes(dto.status)) {
                    throw new BadRequestException(
                        `Invalid status transition from ${existing.status} to ${dto.status}`,
                    );
                }

                let cancellationReason: string | null =
                    existing.cancellationReason;
                let cancelledAt: Date | null = existing.cancelledAt;

                if (dto.status === AppointmentStatus.CANCELLED) {
                    if (
                        !dto.cancellationReason ||
                        dto.cancellationReason.trim().length < 3
                    ) {
                        throw new BadRequestException(
                            'A cancellation reason (at least 3 characters) is required when cancelling an appointment',
                        );
                    }
                    cancellationReason = dto.cancellationReason.trim();
                    cancelledAt = new Date();
                }

                return tx.appointment.update({
                    where: { id },
                    data: {
                        status: dto.status,
                        cancellationReason,
                        cancelledAt,
                    },
                    include: this.appointmentInclude,
                });
            },
            { timeout: 10000 },
        );

        return this.formatAppointment(updated);
    }
}
