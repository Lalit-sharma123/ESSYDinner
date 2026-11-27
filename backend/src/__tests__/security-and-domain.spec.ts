import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { HealthController } from '../health/health.controller';
import { AuthService } from '../auth/auth.service';
import { AllergensService } from '../allergens/allergens.service';
import { QrDiningService } from '../qr-dining/qr-dining.service';
import { VipService } from '../vip/vip.service';
import { ServiceRequestService } from '../service-requests/service-request.service';
import { TaskStatusEnum } from '../service-requests/service-request.dto';
import { TablesService } from '../tables/tables.service';
import { RbacGuard } from '../common/guards/rbac.guard';
import { EventsGateway } from '../sockets/events.gateway';

describe('DineReserve Backend Security & Domain Logic', () => {
  describe('HealthController', () => {
    it('returns ok status when Postgres and Redis respond', async () => {
      const prismaMock = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) } as any;
      const redisMock = { ping: jest.fn().mockResolvedValue('PONG') } as any;
      const controller = new HealthController(prismaMock, redisMock);

      const res = await controller.checkHealth();
      expect(res.status).toBe('ok');
      expect(res.dependencies.database).toBe('up');
      expect(res.dependencies.redis).toBe('up');
    });

    it('throws ServiceUnavailableException when database query fails', async () => {
      const prismaMock = { $queryRaw: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')) } as any;
      const redisMock = { ping: jest.fn().mockResolvedValue('PONG') } as any;
      const controller = new HealthController(prismaMock, redisMock);

      await expect(controller.checkHealth()).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('AuthService OTP & User Sanitization', () => {
    it('rejects hardcoded 123456 OTP bypass when no OTP was requested in Redis', async () => {
      const prismaMock = { user: { findUnique: jest.fn() } } as any;
      const jwtMock = { sign: jest.fn().mockReturnValue('jwt-token') } as any;
      const redisStore = new Map<string, string>();
      const redisMock = {
        get: jest.fn((k: string) => Promise.resolve(redisStore.get(k) ?? null)),
        set: jest.fn((k: string, v: string) => {
          redisStore.set(k, v);
          return Promise.resolve('OK' as const);
        }),
        del: jest.fn((k: string) => {
          redisStore.delete(k);
          return Promise.resolve(1);
        }),
      } as any;

      const authService = new AuthService(prismaMock, jwtMock, redisMock);
      await expect(
        authService.verifyPhoneOtp({ phone: '+1 555-0192', otp: '123456' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('verifies generated Redis OTP and strips passwordHash from response', async () => {
      const prismaMock = {
        user: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'usr_1',
            email: 'john@example.com',
            phone: '+1 555-0192',
            passwordHash: '$2b$10$secretHashValue',
            fullName: 'John Doe',
            role: Role.CUSTOMER,
            membershipTier: 'GOLD',
            rewardPoints: 500,
          }),
        },
      } as any;
      const jwtMock = { sign: jest.fn().mockReturnValue('signed.jwt.token') } as any;
      const redisStore = new Map<string, string>();
      const redisMock = {
        get: jest.fn((k: string) => Promise.resolve(redisStore.get(k) ?? null)),
        set: jest.fn((k: string, v: string) => {
          redisStore.set(k, v);
          return Promise.resolve('OK' as const);
        }),
        del: jest.fn((k: string) => {
          redisStore.delete(k);
          return Promise.resolve(1);
        }),
      } as any;

      const authService = new AuthService(prismaMock, jwtMock, redisMock);
      await authService.requestPhoneOtp({ phone: '+1 555-0192' });
      const issuedOtp = redisStore.get('auth:otp:code:+1 555-0192')!;
      expect(issuedOtp).toMatch(/^\d{6}$/);

      const result = await authService.verifyPhoneOtp({ phone: '+1 555-0192', otp: issuedOtp });
      expect(result.accessToken).toBe('signed.jwt.token');
      expect((result.user as any).passwordHash).toBeUndefined();
      expect(redisStore.has('auth:otp:code:+1 555-0192')).toBe(false);
    });
  });

  describe('RbacGuard', () => {
    it('denies CUSTOMER access to STAFF/MANAGER routes and allows STAFF', () => {
      const reflector = new Reflector();
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([Role.STAFF, Role.MANAGER]);
      const guard = new RbacGuard(reflector);

      const makeCtx = (role: Role): ExecutionContext =>
        ({
          getHandler: () => ({}),
          getClass: () => ({}),
          switchToHttp: () => ({
            getRequest: () => ({ user: { id: 'u1', role } }),
          }),
        }) as unknown as ExecutionContext;

      expect(guard.canActivate(makeCtx(Role.CUSTOMER))).toBe(false);
      expect(guard.canActivate(makeCtx(Role.STAFF))).toBe(true);
    });
  });

  describe('AllergensService Exact Token Matching', () => {
    it('does not falsely match FISH when item only declares Shellfish', async () => {
      const prismaMock = {
        userAllergy: {
          findMany: jest.fn().mockResolvedValue([{ allergenName: 'FISH' }]),
        },
        menuItem: {
          findMany: jest.fn().mockResolvedValue([
            { id: 'mi_shrimp', name: 'Garlic Shrimp', allergensCsv: 'Shellfish', ingredients: [] },
            { id: 'mi_salmon', name: 'Grilled Salmon', allergensCsv: 'Fish, Dairy', ingredients: [] },
          ]),
        },
      } as any;

      const service = new AllergensService(prismaMock);
      const res = await service.validateOrderAllergies('u1', { menuItemIds: ['mi_shrimp', 'mi_salmon'] });
      expect(res.hasConflict).toBe(true);
      expect(res.warnings).toHaveLength(1);
      expect(res.warnings[0].menuItemId).toBe('mi_salmon');
    });
  });

  describe('QrDiningService Ownership & PayShare Idempotency', () => {
    it('prevents double payment on an already-paid share and forbids non-owners', async () => {
      const txMock = {
        billShare: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'share_1',
            isPaid: true,
            splitId: 'split_1',
            split: { sessionId: 'sess_1', session: { userId: 'owner_1' } },
          }),
        },
      };
      const prismaMock = {
        $transaction: jest.fn((cb: any) => cb(txMock)),
      } as any;
      const gatewayMock = { notifyBillSplitUpdate: jest.fn() } as any;

      const service = new QrDiningService(prismaMock, gatewayMock);

      await expect(
        service.payShare('share_1', { id: 'other_user', role: Role.CUSTOMER }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.payShare('share_1', { id: 'owner_1', role: Role.CUSTOMER }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when adding an order item to missing session', async () => {
      const prismaMock = {
        diningSession: { findUnique: jest.fn().mockResolvedValue(null) },
      } as any;
      const gatewayMock = { notifyTableOrderUpdate: jest.fn() } as any;
      const service = new QrDiningService(prismaMock, gatewayMock);

      await expect(
        service.addOrderItem('missing_session', {
          menuItemId: 'mi_1',
          itemName: 'Pasta',
          unitPrice: 20,
          quantity: 1,
          notes: '',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('ServiceRequestService Transitions & VipService IDOR', () => {
    it('rejects invalid transition from COMPLETED to ACCEPTED', async () => {
      const repoMock = {
        getTaskById: jest.fn().mockResolvedValue({
          id: 'task_1',
          taskStatus: TaskStatusEnum.COMPLETED,
        }),
      } as any;
      const gatewayMock = {} as any;
      const service = new ServiceRequestService(repoMock, gatewayMock);

      await expect(
        service.updateTaskStatus('task_1', TaskStatusEnum.ACCEPTED),
      ).rejects.toThrow(BadRequestException);
    });

    it('blocks cross-user VIP profile access for CUSTOMER role and omits passwordHash', async () => {
      const prismaMock = {
        user: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'usr_target',
            email: 'target@example.com',
            phone: '+1 555',
            fullName: 'Target',
            role: Role.CUSTOMER,
            membershipTier: 'GOLD',
            rewardPoints: 100,
            vipProfile: null,
            preferences: [],
            userAllergies: [],
            visitHistories: [],
          }),
        },
      } as any;
      const service = new VipService(prismaMock, {} as any);

      await expect(
        service.getVipProfile('usr_target', { id: 'usr_other', role: Role.CUSTOMER }),
      ).rejects.toThrow(ForbiddenException);

      const selfProfile = await service.getVipProfile('usr_target', {
        id: 'usr_target',
        role: Role.CUSTOMER,
      });
      expect(selfProfile.vipProfile).toBeNull();
      expect((selfProfile.user as any).passwordHash).toBeUndefined();
    });
  });

  describe('TablesService Merge Guard & EventsGateway Room ACL', () => {
    it('rejects merging a table with itself', async () => {
      const service = new TablesService({} as any, {} as any);
      await expect(
        service.mergeTables({ primaryTableId: 't_1', secondaryTableId: 't_1' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('denies customer role joining restaurant operations socket room', async () => {
      const jwt = new JwtService({ secret: 'test-secret' });
      const gateway = new EventsGateway(jwt, {} as any);
      const clientMock = {
        id: 'sock_1',
        data: { user: { id: 'u1', email: 'c@example.com', role: Role.CUSTOMER } },
        join: jest.fn(),
      } as any;

      const res = await gateway.handleJoinRoom('restaurant_rest_1', clientMock);
      expect(res).toEqual({
        event: 'joinRoomError',
        error: 'Insufficient role for restaurant operations room',
      });
      expect(clientMock.join).not.toHaveBeenCalled();
    });
  });
});
