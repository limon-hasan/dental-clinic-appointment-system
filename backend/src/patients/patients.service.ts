import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePatientDto } from './dto/create-patient.dto';
import { UpdatePatientDto } from './dto/update-patient.dto';

@Injectable()
export class PatientsService {
    constructor(private prisma: PrismaService) { }

    async findAll(search?: string) {
        const query = search?.trim();

        const patients = await this.prisma.patient.findMany({
            where: query
                ? {
                    OR: [
                        { name: { contains: query, mode: 'insensitive' } },
                        { phone: { contains: query, mode: 'insensitive' } },
                    ],
                }
                : undefined,
            include: {
                _count: {
                    select: { appointments: true },
                },
            },
            orderBy: { createdAt: 'desc' },
        });

        return patients.map((p) => ({
            id: p.id,
            name: p.name,
            phone: p.phone,
            email: p.email,
            notes: p.notes,
            appointmentCount: p._count.appointments,
            createdAt: p.createdAt,
            updatedAt: p.updatedAt,
        }));
    }

    async findOne(id: string) {
        const patient = await this.prisma.patient.findUnique({
            where: { id },
            include: {
                appointments: {
                    orderBy: { startTime: 'desc' },
                    include: {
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
                    },
                },
            },
        });

        if (!patient) {
            throw new NotFoundException('Patient not found');
        }

        return {
            id: patient.id,
            name: patient.name,
            phone: patient.phone,
            email: patient.email,
            notes: patient.notes,
            createdAt: patient.createdAt,
            updatedAt: patient.updatedAt,
            appointments: patient.appointments.map((appt) => ({
                id: appt.id,
                startTime: appt.startTime,
                endTime: appt.endTime,
                status: appt.status,
                notes: appt.notes,
                cancellationReason: appt.cancellationReason,
                cancelledAt: appt.cancelledAt,
                treatment: appt.treatment,
                dentist: {
                    id: appt.dentist.id,
                    name: appt.dentist.user.name,
                    specialization: appt.dentist.specialization,
                    colorCode: appt.dentist.colorCode,
                },
            })),
        };
    }

    async create(dto: CreatePatientDto) {
        return this.prisma.patient.create({
            data: {
                name: dto.name,
                phone: dto.phone,
                email: dto.email ?? null,
                notes: dto.notes ?? null,
            },
        });
    }

    async update(id: string, dto: UpdatePatientDto) {
        const existing = await this.prisma.patient.findUnique({ where: { id } });
        if (!existing) {
            throw new NotFoundException('Patient not found');
        }

        return this.prisma.patient.update({
            where: { id },
            data: {
                ...(dto.name !== undefined && { name: dto.name }),
                ...(dto.phone !== undefined && { phone: dto.phone }),
                ...(dto.email !== undefined && { email: dto.email }),
                ...(dto.notes !== undefined && { notes: dto.notes }),
            },
        });
    }
}
