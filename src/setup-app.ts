import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function setupHttpApp(app: INestApplication): void {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Payments webhook service')
    .setDescription(
      'Personal demo API. Creates Stripe test-mode Checkout Sessions and applies signed webhook events to orders exactly once.',
    )
    .setVersion('1.0.0')
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swaggerConfig));
}
