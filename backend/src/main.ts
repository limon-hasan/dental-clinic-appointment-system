import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // সব API রুটের শুরুতে /api থাকবে (যেমন: /api/health, /api/auth/login)
  app.setGlobalPrefix('api');

  // ফ্রন্টএন্ড থেকে API কল করার অনুমতি (CORS)
  const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim());

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });

  // গ্লোবাল ইনপুট ভ্যালিডেশন (রিকয়ারমেন্ট অনুযায়ী ভুল ডেটায় পরিষ্কার এরর দেবে)
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = process.env.PORT || 4000;
  await app.listen(port);
  console.log(`Backend running on http://localhost:${port}/api`);
}
bootstrap();
