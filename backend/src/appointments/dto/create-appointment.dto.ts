import { Transform } from 'class-transformer';
import {
    IsDateString,
    IsNotEmpty,
    IsOptional,
    IsString,
} from 'class-validator';

export class CreateAppointmentDto {
    @IsString()
    @IsNotEmpty({ message: 'patientId is required' })
    patientId: string;

    @IsString()
    @IsNotEmpty({ message: 'dentistId is required' })
    dentistId: string;

    @IsString()
    @IsNotEmpty({ message: 'treatmentId is required' })
    treatmentId: string;

    @IsDateString(
        {},
        { message: 'startTime must be a valid ISO 8601 date-time string' },
    )
    startTime: string;

    @IsOptional()
    @Transform(({ value }) => {
        if (value === '' || value === null) return null;
        return typeof value === 'string' ? value.trim() : value;
    })
    @IsString()
    notes?: string | null;
}
