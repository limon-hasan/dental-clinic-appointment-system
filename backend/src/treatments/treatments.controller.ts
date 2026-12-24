import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TreatmentsService } from './treatments.service';

@Controller('treatments')
@UseGuards(JwtAuthGuard)
export class TreatmentsController {
    constructor(private readonly treatmentsService: TreatmentsService) { }

    @Get()
    findAll() {
        return this.treatmentsService.findAll();
    }
}
