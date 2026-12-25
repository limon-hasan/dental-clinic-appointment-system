import { AppointmentStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
    IsDateString,
    IsEnum,
    IsOptional,
    IsString,
} from 'class-validator';

export class UpdateAppointmentDto {
    @IsOptional()
    @IsString()
    dentistId?: string;

    @IsOptional()
    @IsString()
    treatmentId?: string;

    @IsOptional()
    @IsDateString(
        {},
        { message: 'startTime must be a valid ISO 8601 date-time string' },
    )
    startTime?: string;

    @IsOptional()
    @Transform(({ value }) => {
        if (value === '' || value === null) return null;
        return typeof value === 'string' ? value.trim() : value;
    })
    @IsString()
    notes?: string | null;
}

export class UpdateAppointmentStatusDto {
    @IsEnum(AppointmentStatus, {
        message:
            'status must be one of BOOKED, CHECKED_IN, COMPLETED, CANCELLED, NO_SHOW',
    })
    status: AppointmentStatus;

    @IsOptional()
    @Transform(({ value }) => {
        if (value === '' || value === null) return null;
        return typeof value === 'string' ? value.trim() : value;
    })
    @IsString()
    cancellationReason?: string | null;
}
