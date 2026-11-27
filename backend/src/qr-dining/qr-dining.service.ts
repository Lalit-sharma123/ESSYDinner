import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { Role, ServiceRequestType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AddOrderItemDto, CalculateSplitDto, ServiceRequestDto, StartSessionDto } from './dto/qr-dining.dto';
import { EventsGateway } from '../sockets/events.gateway';

const PRIVILEGED_ROLES: Role[] = [
  Role.STAFF,
  Role.MANAGER,
  Role.RESTAURANT_OWNER,
  Role.ADMIN,
];

@Injectable()
export class QrDiningService {
  constructor(
    private prisma: PrismaService,
    private eventsGateway: EventsGateway,
  ) {}

  private assertSessionAccess(session: { userId: string }, actor?: { id: string; role: Role }) {
    if (actor && !PRIVILEGED_ROLES.includes(actor.role) && session.userId !== actor.id) {
      throw new ForbiddenException('You do not have permission to access this dining session');
    }
  }

  async startSession(userId: string, dto: StartSessionDto) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: dto.restaurantId },
    });
    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    return this.prisma.diningSession.create({
      data: {
        userId,
        restaurantId: dto.restaurantId,
        tableNumber: dto.tableNumber,
        status: 'ACTIVE',
      },
    });
  }

  async getActiveSession(userId: string) {
    return this.prisma.diningSession.findFirst({
      where: { userId, status: 'ACTIVE' },
      include: {
        restaurant: true,
        orders: true,
        serviceRequests: true,
        splits: {
          include: { shares: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  }

  async addOrderItem(sessionId: string, dto: AddOrderItemDto, actor?: { id: string; role: Role }) {
    const existingSession = await this.prisma.diningSession.findUnique({
      where: { id: sessionId },
    });
    if (!existingSession) {
      throw new NotFoundException('Dining session not found');
    }
    this.assertSessionAccess(existingSession, actor);

    const { item, subtotal, total } = await this.prisma.$transaction(async (tx) => {
      const createdItem = await tx.diningOrderItem.create({
        data: {
          sessionId,
          menuItemId: dto.menuItemId,
          itemName: dto.itemName,
          unitPrice: dto.unitPrice,
          quantity: dto.quantity,
          notes: dto.notes || '',
        },
      });

      const sessionWithOrders = await tx.diningSession.findUniqueOrThrow({
        where: { id: sessionId },
        include: { orders: true },
      });

      const computedSubtotal = sessionWithOrders.orders.reduce(
        (acc, curr) => acc + curr.unitPrice * curr.quantity,
        0,
      );
      const computedTax = computedSubtotal * 0.08;
      const computedTotal = computedSubtotal + computedTax;

      await tx.diningSession.update({
        where: { id: sessionId },
        data: { subtotal: computedSubtotal, tax: computedTax, total: computedTotal },
      });

      return { item: createdItem, subtotal: computedSubtotal, total: computedTotal };
    });

    this.eventsGateway.notifyTableOrderUpdate(sessionId, {
      action: 'ORDER_ADDED',
      item,
      subtotal,
      total,
    });

    return item;
  }

  async requestService(sessionId: string, dto: ServiceRequestDto, actor?: { id: string; role: Role }) {
    const session = await this.prisma.diningSession.findUnique({
      where: { id: sessionId },
    });
    if (!session) {
      throw new NotFoundException('Dining session not found');
    }
    this.assertSessionAccess(session, actor);

    const { request, task } = await this.prisma.$transaction(async (tx) => {
      const createdRequest = await tx.serviceRequest.create({
        data: {
          restaurantId: session.restaurantId,
          sessionId,
          customerId: session.userId,
          tableNumber: session.tableNumber,
          requestType: dto.requestType as ServiceRequestType,
          status: 'PENDING' as any,
          note: dto.note || '',
        },
      });

      const createdTask = await tx.staffTask.create({
        data: {
          restaurantId: session.restaurantId,
          serviceRequestId: createdRequest.id,
          assignedStaffId: null,
          assignedStaffName: 'Unassigned',
          taskStatus: 'PENDING' as any,
        },
      });

      return { request: createdRequest, task: createdTask };
    });

    this.eventsGateway.notifyServiceRequestCreated(session.restaurantId, request);
    this.eventsGateway.notifyStaffTaskAssigned(session.restaurantId, task);
    this.eventsGateway.notifyDashboardUpdated(session.restaurantId, {
      type: 'SERVICE_REQUEST_NEW',
      data: request,
    });

    return request;
  }

  async calculateAndCreateSplit(
    sessionId: string,
    dto: CalculateSplitDto,
    actor?: { id: string; role: Role },
  ) {
    const session = await this.prisma.diningSession.findUnique({
      where: { id: sessionId },
      include: { orders: true },
    });

    if (!session) {
      throw new NotFoundException('Dining session not found');
    }
    this.assertSessionAccess(session, actor);

    if (session.orders.length === 0) {
      throw new BadRequestException('Cannot split a bill with no order items');
    }

    const subtotal = session.orders.reduce((sum, o) => sum + o.unitPrice * o.quantity, 0);
    const tax = subtotal * 0.08;
    const tipPercent = dto.tipPercent ?? 15.0;
    const tip = subtotal * (tipPercent / 100);
    const grandTotal = subtotal + tax + tip;

    const sharesData: {
      attendeeName: string;
      itemIdsJson: string;
      subtotal: number;
      tax: number;
      tip: number;
      totalShare: number;
    }[] = [];

    if (dto.splitType === 'EQUAL') {
      const numAttendees = Math.max(1, dto.numAttendees || 2);
      const shareSubtotal = Math.round((subtotal / numAttendees) * 100) / 100;
      const shareTax = Math.round((tax / numAttendees) * 100) / 100;
      const shareTip = Math.round((tip / numAttendees) * 100) / 100;
      const shareTotal = Math.round((grandTotal / numAttendees) * 100) / 100;

      for (let i = 1; i <= numAttendees; i++) {
        sharesData.push({
          attendeeName: `Guest ${i}`,
          itemIdsJson: JSON.stringify(session.orders.map((o) => o.id)),
          subtotal: shareSubtotal,
          tax: shareTax,
          tip: shareTip,
          totalShare: shareTotal,
        });
      }
    } else if (dto.splitType === 'ITEMIZED') {
      if (!dto.attendees || dto.attendees.length === 0) {
        throw new BadRequestException('Attendee item assignments are required for itemized split');
      }

      const orderItemMap = new Map(session.orders.map((o) => [o.id, o]));

      for (const att of dto.attendees) {
        let attSubtotal = 0;
        const validItemIds: string[] = [];

        for (const itemId of att.itemIds || []) {
          const item = orderItemMap.get(itemId);
          if (item) {
            attSubtotal += item.unitPrice * item.quantity;
            validItemIds.push(itemId);
          }
        }

        const proportion = subtotal > 0 ? attSubtotal / subtotal : 0;
        const attTax = Math.round(tax * proportion * 100) / 100;
        const attTip = Math.round(tip * proportion * 100) / 100;
        const attTotal = Math.round((attSubtotal + attTax + attTip) * 100) / 100;

        sharesData.push({
          attendeeName: att.attendeeName,
          itemIdsJson: JSON.stringify(validItemIds),
          subtotal: Math.round(attSubtotal * 100) / 100,
          tax: attTax,
          tip: attTip,
          totalShare: attTotal,
        });
      }
    }

    const split = await this.prisma.$transaction(async (tx) => {
      const createdSplit = await tx.billSplit.create({
        data: {
          sessionId,
          splitType: dto.splitType,
          numAttendees: sharesData.length,
          tipPercent,
          subtotal: Math.round(subtotal * 100) / 100,
          tax: Math.round(tax * 100) / 100,
          tip: Math.round(tip * 100) / 100,
          grandTotal: Math.round(grandTotal * 100) / 100,
          shares: {
            create: sharesData,
          },
        },
        include: {
          shares: true,
        },
      });

      await tx.diningSession.update({
        where: { id: sessionId },
        data: { status: 'BILL_REQUESTED' },
      });

      return createdSplit;
    });

    this.eventsGateway.notifyBillSplitUpdate(sessionId, {
      action: 'SPLIT_CREATED',
      split,
    });

    return split;
  }

  async getLatestSplit(sessionId: string, actor?: { id: string; role: Role }) {
    const session = await this.prisma.diningSession.findUnique({
      where: { id: sessionId },
    });
    if (!session) {
      throw new NotFoundException('Dining session not found');
    }
    this.assertSessionAccess(session, actor);

    return this.prisma.billSplit.findFirst({
      where: { sessionId },
      include: { shares: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async payShare(shareId: string, actor?: { id: string; role: Role }) {
    const result = await this.prisma.$transaction(async (tx) => {
      const share = await tx.billShare.findUnique({
        where: { id: shareId },
        include: { split: { include: { session: true } } },
      });

      if (!share) {
        throw new NotFoundException('Bill share not found');
      }
      this.assertSessionAccess(share.split.session, actor);

      if (share.isPaid) {
        throw new BadRequestException('This bill share has already been paid');
      }

      const updatedShare = await tx.billShare.update({
        where: { id: shareId },
        data: {
          isPaid: true,
          paidAt: new Date(),
        },
      });

      const allShares = await tx.billShare.findMany({
        where: { splitId: share.splitId },
      });

      const allPaid = allShares.every((s) => s.isPaid);

      if (allPaid) {
        await tx.diningSession.update({
          where: { id: share.split.sessionId },
          data: { status: 'COMPLETED' },
        });
      }

      return {
        updatedShare,
        allPaid,
        sessionId: share.split.sessionId,
      };
    });

    this.eventsGateway.notifyBillSplitUpdate(result.sessionId, {
      action: 'SHARE_PAID',
      shareId,
      allPaid: result.allPaid,
    });

    return { updatedShare: result.updatedShare, allPaid: result.allPaid };
  }
}
