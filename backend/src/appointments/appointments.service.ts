import {
    BadRequestException,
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
import {
    dhakaDateStringToUtcRange,
    dhakaDateTimeToUtc,
    formatMinutesToTime,
    parseTimeToMinutes,
    rangesOverlap,
} from './utils/clinic-time.util';

// যে স্ট্যাটাসগুলো একটি টাইম স্লট দখল করে রাখে (CANCELLED ও NO_SHOW স্লট ছেড়ে দেয়)
export const ACTIVE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
    AppointmentStatus.BOOKED,
    AppointmentStatus.CHECKED_IN,
    AppointmentStatus.COMPLETED,
];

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

    async findAll(
        query: ListAppointmentsQueryDto,
        currentUser: AuthenticatedUser,
    ) {
        const where: Prisma.AppointmentWhereInput = {};

        // ডেন্টিস্ট হলে শুধু নিজের অ্যাপয়েন্টমেন্টই দেখতে পারবে
        if (currentUser.role === Role.DENTIST) {
            if (!currentUser.dentistId) {
                throw new ForbiddenException('Dentist profile not linked to account');
            }
            where.dentistId = currentUser.dentistId;
        } else if (query.dentistId) {
            where.dentistId = query.dentistId;
        }

        if (query.status) {
            where.status = query.status;
        }

        // দিন অথবা সপ্তাহের (date range) ফিল্টার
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
            throw new ForbiddenException('You can only view your own appointments');
        }

        return this.formatAppointment(appointment);
    }

    async getAvailableSlots(query: AvailableSlotsQueryDto) {
        const { dentistId, treatmentId, date, excludeAppointmentId } = query;
        const { startUtc, endUtc, dayOfWeek } = dhakaDateStringToUtcRange(date);

        // ১. ডেন্টিস্ট ও ওই দিনের ওয়ার্কিং আওয়ার আনা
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

        // ২. ট্রিটমেন্টের ডিউরেশন আনা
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

        // ৩. ওই দিনে ডেন্টিস্টের সক্রিয় (active) অ্যাপয়েন্টমেন্টগুলো আনা
        const existingAppointments = await this.prisma.appointment.findMany({
            where: {
                dentistId,
                status: { in: ACTIVE_APPOINTMENT_STATUSES },
                ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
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

        // ৪. প্রতি ১৫ মিনিট পরপর চেক করে ফ্রি স্লট বের করা
        for (
            let slotStartMin = workStartMin;
            slotStartMin + treatment.durationMinutes <= workEndMin;
            slotStartMin += SLOT_STEP_MINUTES
        ) {
            const slotEndMin = slotStartMin + treatment.durationMinutes;

            // ব্রেকের সাথে ওভারল্যাপ করলে বাদ
            if (
                breakStartMin !== null &&
                breakEndMin !== null &&
                rangesOverlap(slotStartMin, slotEndMin, breakStartMin, breakEndMin)
            ) {
                continue;
            }

            const slotStartUtc = dhakaDateTimeToUtc(date, slotStartMin);
            const slotEndUtc = dhakaDateTimeToUtc(date, slotEndMin);

            // অতীতের সময় হলে বাদ
            if (slotStartUtc.getTime() < nowMs) {
                continue;
            }

            // অন্য কোনো সক্রিয় অ্যাপয়েন্টমেন্টের সাথে ওভারল্যাপ করলে বাদ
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
}
