import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
    extends PrismaClient
    implements OnModuleInit, OnModuleDestroy {
    // NestJS সার্ভার চালু হওয়ার সাথে সাথে PostgreSQL-এ কানেক্ট হবে
    async onModuleInit() {
        await this.$connect();
    }

    // সার্ভার বন্ধ হলে পরিষ্কারভাবে ডাটাবেস কানেকশন ক্লোজ করবে
    async onModuleDestroy() {
        await this.$disconnect();
    }
}
