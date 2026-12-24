import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class UpdatePatientDto {
    @IsOptional()
    @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
    @IsString()
    @MinLength(2, { message: 'Patient name must be at least 2 characters' })
    name?: string;

    @IsOptional()
    @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
    @IsString()
    @MinLength(6, { message: 'Phone number must be at least 6 characters' })
    phone?: string;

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
