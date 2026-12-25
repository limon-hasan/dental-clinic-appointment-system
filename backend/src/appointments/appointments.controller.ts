import {
    Body,
    Controller,
    Get,
    Param,
    Patch,
    Post,
    Query,
    UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { AppointmentsService } from './appointments.service';
import {
    AvailableSlotsQueryDto,
    ListAppointmentsQueryDto,
} from './dto/appointment-query.dto';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import {
    UpdateAppointmentDto,
    UpdateAppointmentStatusDto,
} from './dto/update-appointment.dto';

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

    @Post()
    @Roles(Role.RECEPTIONIST)
    create(@Body() dto: CreateAppointmentDto) {
        return this.appointmentsService.create(dto);
    }

    @Patch(':id')
    @Roles(Role.RECEPTIONIST)
    update(@Param('id') id: string, @Body() dto: UpdateAppointmentDto) {
        return this.appointmentsService.update(id, dto);
    }

    @Patch(':id/status')
    @Roles(Role.RECEPTIONIST, Role.DENTIST)
    updateStatus(
        @Param('id') id: string,
        @Body() dto: UpdateAppointmentStatusDto,
        @CurrentUser() user: AuthenticatedUser,
    ) {
        return this.appointmentsService.updateStatus(id, dto, user);
    }
}
