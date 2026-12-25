import { AppointmentStatus } from '@prisma/client';
import {
    IsEnum,
    IsNotEmpty,
    IsOptional,
    IsString,
    Matches,
} from 'class-validator';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export class ListAppointmentsQueryDto {
    @IsOptional()
    @Matches(DATE_REGEX, { message: 'date must be in YYYY-MM-DD format' })
    date?: string;

    @IsOptional()
    @Matches(DATE_REGEX, { message: 'startDate must be in YYYY-MM-DD format' })
    startDate?: string;

    @IsOptional()
    @Matches(DATE_REGEX, { message: 'endDate must be in YYYY-MM-DD format' })
    endDate?: string;

    @IsOptional()
    @IsString()
    dentistId?: string;

    @IsOptional()
    @IsEnum(AppointmentStatus)
    status?: AppointmentStatus;
}

export class AvailableSlotsQueryDto {
    @IsString()
    @IsNotEmpty({ message: 'dentistId is required' })
    dentistId: string;

    @IsString()
    @IsNotEmpty({ message: 'treatmentId is required' })
    treatmentId: string;

    @Matches(DATE_REGEX, { message: 'date must be in YYYY-MM-DD format' })
    date: string;

    // রিশিডিউল করার সময় বর্তমান অ্যাপয়েন্টমেন্টের নিজের স্লট বাদ দেওয়ার জন্য
    @IsOptional()
    @IsString()
    excludeAppointmentId?: string;
}
