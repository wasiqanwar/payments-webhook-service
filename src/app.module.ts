import { MiddlewareConsumer, Module, NestModule, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { CorrelationMiddleware } from './common/correlation.middleware';
import { LoggerModule } from './common/logger.module';
import { AppConfigModule } from './config/app-config.module';
import { APP_CONFIG } from './config/tokens';
import type { AppConfig } from './config/env';
import { CreateOrders1764460800000 } from './database/migrations/1764460800000-CreateOrders';
import { CreateProcessedEvents1764460801000 } from './database/migrations/1764460801000-CreateProcessedEvents';
import { HealthModule } from './health/health.module';
import { InboxModule } from './inbox/inbox.module';
import { OrdersModule } from './orders/orders.module';
import { WebhooksModule } from './webhooks/webhooks.module';

@Module({
  imports: [
    AppConfigModule,
    LoggerModule,
    TypeOrmModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        type: 'postgres' as const,
        url: config.databaseUrl,
        autoLoadEntities: true,
        synchronize: false,
        migrationsRun: true,
        migrations: [CreateOrders1764460800000, CreateProcessedEvents1764460801000],
      }),
    }),
    HealthModule,
    OrdersModule,
    InboxModule,
    WebhooksModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationMiddleware).forRoutes('*');
  }
}
