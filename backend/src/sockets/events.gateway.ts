import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

interface SocketUser {
  id: string;
  email: string;
  role: Role;
}

const PRIVILEGED_ROLES: Role[] = [
  Role.STAFF,
  Role.MANAGER,
  Role.RESTAURANT_OWNER,
  Role.ADMIN,
];

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class EventsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private logger = new Logger('EventsGateway');

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token = this.extractToken(client);
      if (!token) {
        this.logger.warn(`Disconnecting unauthenticated socket: ${client.id}`);
        client.disconnect(true);
        return;
      }

      const payload = this.jwtService.verify<{ sub: string; email: string; role: Role }>(token);
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, email: true, role: true },
      });

      if (!user) {
        client.disconnect(true);
        return;
      }

      client.data.user = user as SocketUser;
      this.logger.log(`Authenticated client connected: ${client.id} (${user.role})`);
    } catch (err: any) {
      this.logger.warn(`Socket authentication failed for ${client.id}: ${err?.message || err}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('joinRoom')
  async handleJoinRoom(@MessageBody() room: string, @ConnectedSocket() client: Socket) {
    const user = client.data?.user as SocketUser | undefined;
    if (!user || typeof room !== 'string') {
      return { event: 'joinRoomError', error: 'Unauthorized' };
    }

    const isPrivileged = PRIVILEGED_ROLES.includes(user.role);

    if (room.startsWith('restaurant_')) {
      if (!isPrivileged) {
        return { event: 'joinRoomError', error: 'Insufficient role for restaurant operations room' };
      }
    } else if (room.startsWith('session_')) {
      const sessionId = room.slice('session_'.length);
      if (!isPrivileged) {
        const session = await this.prisma.diningSession.findUnique({
          where: { id: sessionId },
          select: { userId: true },
        });
        if (!session || session.userId !== user.id) {
          return { event: 'joinRoomError', error: 'Forbidden session room' };
        }
      }
    } else if (!room.startsWith('waitlist_')) {
      return { event: 'joinRoomError', error: 'Invalid room prefix' };
    }

    await client.join(room);
    this.logger.log(`Client ${client.id} joined room ${room}`);
    return { event: 'joinedRoom', room };
  }

  notifyWaitlistUpdate(restaurantId: string, payload: any) {
    this.server?.to(`waitlist_${restaurantId}`).emit('waitlistUpdated', payload);
  }

  notifyTableOrderUpdate(sessionId: string, payload: any) {
    this.server?.to(`session_${sessionId}`).emit('orderStatusChanged', payload);
  }

  notifyBillSplitUpdate(sessionId: string, payload: any) {
    this.server?.to(`session_${sessionId}`).emit('billSplitUpdated', payload);
  }

  notifyTableUpdated(restaurantId: string, event: string, payload: any) {
    this.server?.to(`restaurant_${restaurantId}`).emit(event, payload);
  }

  notifyParkingUpdated(restaurantId: string, event: string, payload: any) {
    this.server?.to(`restaurant_${restaurantId}`).emit(event, payload);
  }

  notifyDashboardUpdated(restaurantId: string, payload: any) {
    this.server?.to(`restaurant_${restaurantId}`).emit('dashboard.updated', payload);
    this.server?.to(`restaurant_${restaurantId}`).emit('analytics.updated', payload);
  }

  notifyVipArrived(restaurantId: string, payload: any) {
    this.server?.to(`restaurant_${restaurantId}`).emit('vip.arrived', payload);
    this.server?.to(`restaurant_${restaurantId}`).emit('customer.checkedin', payload);
  }

  notifyServiceRequestCreated(restaurantId: string, payload: any) {
    this.server?.to(`restaurant_${restaurantId}`).emit('service_request_created', payload);
  }

  notifyServiceRequestUpdated(restaurantId: string, payload: any) {
    this.server?.to(`restaurant_${restaurantId}`).emit('service_request_updated', payload);
  }

  notifyStaffTaskAssigned(restaurantId: string, payload: any) {
    this.server?.to(`restaurant_${restaurantId}`).emit('staff_task_assigned', payload);
  }

  notifyStaffTaskAccepted(restaurantId: string, payload: any) {
    this.server?.to(`restaurant_${restaurantId}`).emit('staff_task_accepted', payload);
  }

  notifyStaffTaskStarted(restaurantId: string, payload: any) {
    this.server?.to(`restaurant_${restaurantId}`).emit('staff_task_started', payload);
  }

  notifyStaffTaskCompleted(restaurantId: string, payload: any) {
    this.server?.to(`restaurant_${restaurantId}`).emit('staff_task_completed', payload);
  }

  notifyStaffStatusChanged(restaurantId: string, payload: any) {
    this.server?.to(`restaurant_${restaurantId}`).emit('staff_status_changed', payload);
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake?.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }
    const header = client.handshake?.headers?.authorization;
    if (typeof header === 'string' && header.trim()) {
      return header.replace(/^Bearer\s+/i, '').trim();
    }
    return null;
  }
}
