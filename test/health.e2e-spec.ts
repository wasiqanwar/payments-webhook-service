import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupHttpApp } from '../src/setup-app';

describe('Health', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true });
    setupHttpApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports that the API and database are up', async () => {
    const response = await request(app.getHttpServer()).get('/health').expect(200);

    expect(response.body).toEqual({ status: 'ok', database: 'up' });
    expect(response.headers['x-request-id']).toEqual(expect.any(String));
  });

  it('serves the OpenAPI UI', async () => {
    const response = await request(app.getHttpServer()).get('/docs').expect(200);
    expect(response.text).toContain('swagger');
  });

  it('echoes a valid correlation id', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .set('x-request-id', 'trace-abc')
      .expect(200);

    expect(response.headers['x-request-id']).toBe('trace-abc');
  });
});
