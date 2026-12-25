import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { AppointmentsService } from './appointments.service';
import {
    AvailableSlotsQueryDto,
    ListAppointmentsQueryDto,
} from './dto/appointment-query.dto';

@Controller('appointments')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AppointmentsController {
    constructor(private readonly appointmentsService: AppointmentsService) { }

    @Get()
    findAll(
        @Query() query: ListAppointmentsQueryDto,
        @CurrentUser() user: AuthenticatedUser,
    ) {
        return this.appointmentsService.findAll(query, user);
    }

    @Get('available-slots')
    getAvailableSlots(@Query() query: AvailableSlotsQueryDto) {
        return this.appointmentsService.getAvailableSlots(query);
    }

    @Get(':id')
    findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
        return this.appointmentsService.findOne(id, user);
    }
}
