import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TreatmentsService {
    constructor(private prisma: PrismaService) { }

    findAll() {
        return this.prisma.treatment.findMany({
            orderBy: { durationMinutes: 'asc' },
        });
    }
}
