import { Transform, Type } from 'class-transformer';
import {
    ArrayMinSize,
    IsArray,
    IsBoolean,
    IsInt,
    IsOptional,
    Matches,
    Max,
    Min,
    ValidateNested,
} from 'class-validator';

const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export class WorkingHourItemDto {
    @IsInt()
    @Min(0)
    @Max(6)
    dayOfWeek: number;

    @IsBoolean()
    isWorking: boolean;

    @Matches(TIME_24H_REGEX, {
        message: 'startTime must be in HH:mm format (e.g., 09:00)',
    })
    startTime: string;

    @Matches(TIME_24H_REGEX, {
        message: 'endTime must be in HH:mm format (e.g., 17:00)',
    })
    endTime: string;

    @IsOptional()
    @Transform(({ value }) => (value === '' ? null : value))
    @Matches(TIME_24H_REGEX, {
        message: 'breakStart must be in HH:mm format (e.g., 13:00)',
    })
    breakStart?: string | null;

    @IsOptional()
    @Transform(({ value }) => (value === '' ? null : value))
    @Matches(TIME_24H_REGEX, {
        message: 'breakEnd must be in HH:mm format (e.g., 14:00)',
    })
    breakEnd?: string | null;
}

export class UpdateWorkingHoursDto {
    @IsArray()
    @ArrayMinSize(1)
    @ValidateNested({ each: true })
    @Type(() => WorkingHourItemDto)
    workingHours: WorkingHourItemDto[];
}
