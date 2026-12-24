import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { DentistsService } from './dentists.service';
import { UpdateWorkingHoursDto } from './dto/update-working-hours.dto';

@Controller('dentists')
@UseGuards(JwtAuthGuard)
export class DentistsController {
    constructor(private readonly dentistsService: DentistsService) { }

    @Get()
    findAll() {
        return this.dentistsService.findAll();
    }

    @Get(':id')
    findOne(@Param('id') id: string) {
        return this.dentistsService.findOne(id);
    }

    @Patch(':id/working-hours')
    updateWorkingHours(
        @Param('id') id: string,
        @Body() dto: UpdateWorkingHoursDto,
        @CurrentUser() user: AuthenticatedUser,
    ) {
        return this.dentistsService.updateWorkingHours(id, dto, user);
    }
}
