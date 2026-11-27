import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Service Requests & Staff Tasks (e2e)', () => {
  let app: INestApplication;
  let customerToken: string;
  let staffToken: string;
  let diningSessionId: string;
  let createdTaskId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.init();

    const customerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'john.doe@example.com', password: 'Password123!' });
    customerToken = customerLogin.body.accessToken;

    const staffLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'staff@lumina.com', password: 'Password123!' });
    staffToken = staffLogin.body.accessToken;

    const sessionRes = await request(app.getHttpServer())
      .post('/api/v1/qr-dining/session')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ restaurantId: 'rest_1', tableNumber: 'T-04' });
    diningSessionId = sessionRes.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('/api/v1/service-requests (POST) - Rejects unauthenticated requests', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/service-requests')
      .send({ diningSessionId, requestType: 'WATER' })
      .expect(401);
  });

  it('/api/v1/service-requests (POST) - Create Water Request', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/service-requests')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        restaurantId: 'rest_1',
        diningSessionId,
        tableNumber: 'T-04',
        requestType: 'WATER',
        priority: 'NORMAL',
        notes: 'Cold water please',
        items: [
          {
            itemName: 'Sparkling Water',
            quantity: 2,
            price: 4.5,
            specialInstructions: 'With ice & lemon',
          },
        ],
      })
      .expect(201);

    expect(response.body).toHaveProperty('request');
    expect(response.body.request.requestType).toBe('WATER');
    expect(response.body.request.items).toHaveLength(1);
    createdTaskId = response.body.task.id;
  });

  it('/api/v1/service-requests/my (GET) - Get Customer Active Requests', async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/service-requests/my?sessionId=${diningSessionId}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(Array.isArray(response.body)).toBe(true);
    expect(response.body.length).toBeGreaterThan(0);
  });

  it('/api/v1/staff/tasks (GET) - Forbids customer role', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/staff/tasks?restaurantId=rest_1')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
  });

  it('/api/v1/staff/tasks (GET) - Get Staff Tasks Queue', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/staff/tasks?restaurantId=rest_1')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    expect(Array.isArray(response.body)).toBe(true);
  });

  it('/api/v1/staff/tasks/:id/accept (PATCH) - Staff Accepts Task', async () => {
    if (!createdTaskId) return;
    const response = await request(app.getHttpServer())
      .patch(`/api/v1/staff/tasks/${createdTaskId}/accept`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    expect(response.body.taskStatus).toBe('ACCEPTED');
  });

  it('/api/v1/staff/tasks/:id/start (PATCH) - Staff Starts Task', async () => {
    if (!createdTaskId) return;
    const response = await request(app.getHttpServer())
      .patch(`/api/v1/staff/tasks/${createdTaskId}/start`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    expect(response.body.taskStatus).toBe('IN_PROGRESS');
  });

  it('/api/v1/staff/tasks/:id/complete (PATCH) - Staff Completes Task', async () => {
    if (!createdTaskId) return;
    const response = await request(app.getHttpServer())
      .patch(`/api/v1/staff/tasks/${createdTaskId}/complete`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    expect(response.body.taskStatus).toBe('COMPLETED');
    expect(response.body.serviceRequest.isResolved).toBe(true);
  });
});
