import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Role } from '@prisma/client';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';

export interface AuthenticatedUser {
    id: string;
    name: string;
    email: string;
    role: Role;
    dentistId: string | null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(
        configService: ConfigService,
        private prisma: PrismaService,
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey:
                configService.get<string>('JWT_SECRET') || 'fallback-dev-secret',
        });
    }

    async validate(payload: { sub: string }): Promise<AuthenticatedUser> {
        const user = await this.prisma.user.findUnique({
            where: { id: payload.sub },
            include: {
                dentist: {
                    select: { id: true },
                },
            },
        });

        if (!user) {
            throw new UnauthorizedException('User no longer exists');
        }

        return {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            dentistId: user.dentist?.id ?? null,
        };
    }
}
