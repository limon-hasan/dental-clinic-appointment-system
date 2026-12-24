import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { UpdateWorkingHoursDto } from './dto/update-working-hours.dto';

@Injectable()
export class DentistsService {
    constructor(private prisma: PrismaService) { }

    private toMinutes(time: string): number {
        const [hours, minutes] = time.split(':').map(Number);
        return hours * 60 + minutes;
    }

    async findAll() {
        const dentists = await this.prisma.dentist.findMany({
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                    },
                },
                workingHours: {
                    orderBy: { dayOfWeek: 'asc' },
                },
            },
            orderBy: { createdAt: 'asc' },
        });

        return dentists.map((d) => ({
            id: d.id,
            userId: d.userId,
            name: d.user.name,
            email: d.user.email,
            specialization: d.specialization,
            phone: d.phone,
            colorCode: d.colorCode,
            workingHours: d.workingHours,
        }));
    }

    async findOne(id: string) {
        const dentist = await this.prisma.dentist.findUnique({
            where: { id },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                    },
                },
                workingHours: {
                    orderBy: { dayOfWeek: 'asc' },
                },
            },
        });

        if (!dentist) {
            throw new NotFoundException('Dentist not found');
        }

        return {
            id: dentist.id,
            userId: dentist.userId,
            name: dentist.user.name,
            email: dentist.user.email,
            specialization: dentist.specialization,
            phone: dentist.phone,
            colorCode: dentist.colorCode,
            workingHours: dentist.workingHours,
        };
    }

    async updateWorkingHours(
        dentistId: string,
        dto: UpdateWorkingHoursDto,
        currentUser: AuthenticatedUser,
    ) {
        const dentist = await this.prisma.dentist.findUnique({
            where: { id: dentistId },
        });
        if (!dentist) {
            throw new NotFoundException('Dentist not found');
        }

        if (
            currentUser.role === Role.DENTIST &&
            currentUser.dentistId !== dentistId
        ) {
            throw new ForbiddenException(
                'You can only update your own working hours',
            );
        }

        const seenDays = new Set<number>();

        for (const item of dto.workingHours) {
            if (seenDays.has(item.dayOfWeek)) {
                throw new BadRequestException(
                    `Duplicate entry found for dayOfWeek ${item.dayOfWeek}`,
                );
            }
            seenDays.add(item.dayOfWeek);

            if (!item.isWorking) {
                continue;
            }

            const startMin = this.toMinutes(item.startTime);
            const endMin = this.toMinutes(item.endTime);

            if (startMin >= endMin) {
                throw new BadRequestException(
                    `Day ${item.dayOfWeek}: endTime (${item.endTime}) must be after startTime (${item.startTime})`,
                );
            }

            const hasBreakStart = Boolean(item.breakStart);
            const hasBreakEnd = Boolean(item.breakEnd);

            if (hasBreakStart !== hasBreakEnd) {
                throw new BadRequestException(
                    `Day ${item.dayOfWeek}: both breakStart and breakEnd must be provided together`,
                );
            }

            if (item.breakStart && item.breakEnd) {
                const breakStartMin = this.toMinutes(item.breakStart);
                const breakEndMin = this.toMinutes(item.breakEnd);

                if (breakStartMin >= breakEndMin) {
                    throw new BadRequestException(
                        `Day ${item.dayOfWeek}: breakEnd must be after breakStart`,
                    );
                }

                if (breakStartMin < startMin || breakEndMin > endMin) {
                    throw new BadRequestException(
                        `Day ${item.dayOfWeek}: break must fall within working hours (${item.startTime} - ${item.endTime})`,
                    );
                }

                if (breakEndMin - breakStartMin >= endMin - startMin) {
                    throw new BadRequestException(
                        `Day ${item.dayOfWeek}: break cannot cover the entire working shift`,
                    );
                }
            }
        }

        await this.prisma.$transaction(
            dto.workingHours.map((item) =>
                this.prisma.workingHours.upsert({
                    where: {
                        dentistId_dayOfWeek: {
                            dentistId,
                            dayOfWeek: item.dayOfWeek,
                        },
                    },
                    update: {
                        isWorking: item.isWorking,
                        startTime: item.startTime,
                        endTime: item.endTime,
                        breakStart: item.isWorking ? (item.breakStart ?? null) : null,
                        breakEnd: item.isWorking ? (item.breakEnd ?? null) : null,
                    },
                    create: {
                        dentistId,
                        dayOfWeek: item.dayOfWeek,
                        isWorking: item.isWorking,
                        startTime: item.startTime,
                        endTime: item.endTime,
                        breakStart: item.isWorking ? (item.breakStart ?? null) : null,
                        breakEnd: item.isWorking ? (item.breakEnd ?? null) : null,
                    },
                }),
            ),
        );

        return this.findOne(dentistId);
    }
}
