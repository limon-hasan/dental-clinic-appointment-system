import { Transform } from 'class-transformer';
import {
    IsEmail,
    IsNotEmpty,
    IsOptional,
    IsString,
    MinLength,
} from 'class-validator';

export class CreatePatientDto {
    @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
    @IsString()
    @IsNotEmpty({ message: 'Patient name is required' })
    @MinLength(2, { message: 'Patient name must be at least 2 characters' })
    name: string;

    @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
    @IsString()
    @IsNotEmpty({ message: 'Phone number is required' })
    @MinLength(6, { message: 'Phone number must be at least 6 characters' })
    phone: string;

    @IsOptional()
    @Transform(({ value }) => {
        if (value === '' || value === null) return null;
        return typeof value === 'string' ? value.trim().toLowerCase() : value;
    })
    @IsEmail({}, { message: 'Please provide a valid email address' })
    email?: string | null;

    @IsOptional()
    @Transform(({ value }) => {
        if (value === '' || value === null) return null;
        return typeof value === 'string' ? value.trim() : value;
    })
    @IsString()
    notes?: string | null;
}
