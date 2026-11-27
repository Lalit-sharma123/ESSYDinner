import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateServiceRequestDto, TaskStatusEnum } from './service-request.dto';

@Injectable()
export class ServiceRequestRepository {
  constructor(private prisma: PrismaService) {}

  async createServiceRequest(dto: CreateServiceRequestDto) {
    const session = await this.prisma.diningSession.findUnique({
      where: { id: dto.diningSessionId },
    });
    if (!session) {
      throw new NotFoundException(`Dining session ${dto.diningSessionId} not found`);
    }

    const restaurantId = dto.restaurantId || session.restaurantId;
    const tableNumber = dto.tableNumber || session.tableNumber || 'T-01';
    const priority = dto.priority || 'NORMAL';
    const notes = dto.notes || '';
    const bookingId = dto.bookingId?.trim() ? dto.bookingId.trim() : null;
    const customerId = dto.customerId?.trim() ? dto.customerId.trim() : session.userId || null;

    if (bookingId) {
      const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
      if (!booking) {
        throw new NotFoundException(`Booking ${bookingId} not found`);
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const req = await tx.serviceRequest.create({
        data: {
          restaurantId,
          bookingId,
          sessionId: dto.diningSessionId,
          customerId,
          tableId: dto.tableId || '',
          tableNumber,
          requestType: dto.requestType as any,
          status: 'PENDING' as any,
          priority,
          note: notes,
          items: dto.items && dto.items.length > 0
            ? {
                create: dto.items.map((item) => ({
                  menuItemId: item.menuItemId || '',
                  itemName: item.itemName,
                  quantity: item.quantity,
                  price: item.price || 0.0,
                  specialInstructions: item.specialInstructions || '',
                })),
              }
            : undefined,
        },
        include: {
          items: true,
        },
      });

      const task = await tx.staffTask.create({
        data: {
          restaurantId,
          serviceRequestId: req.id,
          assignedStaffId: null,
          assignedStaffName: 'Unassigned',
          taskStatus: 'PENDING' as any,
        },
      });

      const hydratedReq = await tx.serviceRequest.findUniqueOrThrow({
        where: { id: req.id },
        include: { items: true, staffTasks: true },
      });

      return { request: hydratedReq, task };
    });
  }

  async getSessionById(sessionId: string) {
    return this.prisma.diningSession.findUnique({
      where: { id: sessionId },
    });
  }

  async getTaskById(taskId: string) {
    return this.prisma.staffTask.findUnique({
      where: { id: taskId },
      include: { serviceRequest: true },
    });
  }

  async getMyRequests(sessionId: string) {
    return this.prisma.serviceRequest.findMany({
      where: { sessionId },
      include: { items: true, staffTasks: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getRequestById(id: string) {
    return this.prisma.serviceRequest.findUnique({
      where: { id },
      include: { items: true, staffTasks: true },
    });
  }

  async getAllStaffTasks(restaurantId: string = 'rest_1') {
    return this.prisma.staffTask.findMany({
      where: { restaurantId },
      include: {
        serviceRequest: {
          include: { items: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateTaskStatus(taskId: string, status: TaskStatusEnum, changedBy = 'STAFF') {
    return this.prisma.$transaction(async (tx) => {
      const task = await tx.staffTask.findUnique({
        where: { id: taskId },
        include: { serviceRequest: true },
      });

      if (!task) return null;

      const now = new Date();
      const updateData: any = { taskStatus: status as any };

      if (status === TaskStatusEnum.ACCEPTED) {
        updateData.acceptedAt = now;
      } else if (status === TaskStatusEnum.IN_PROGRESS) {
        updateData.startedAt = now;
      } else if (status === TaskStatusEnum.COMPLETED) {
        updateData.completedAt = now;
      }

      const updatedTask = await tx.staffTask.update({
        where: { id: taskId },
        data: updateData,
        include: {
          serviceRequest: {
            include: { items: true },
          },
        },
      });

      await tx.serviceRequest.update({
        where: { id: task.serviceRequestId },
        data: {
          status: status as any,
          isResolved: status === TaskStatusEnum.COMPLETED,
        },
      });

      await tx.taskHistory.create({
        data: {
          taskId,
          previousStatus: task.taskStatus,
          newStatus: status as any,
          changedBy,
        },
      });

      return updatedTask;
    });
  }

  async assignTask(taskId: string, staffId: string, staffName = 'Assigned Waiter') {
    return this.prisma.$transaction(async (tx) => {
      const staffUser = await tx.user.findUnique({ where: { id: staffId } });
      if (!staffUser) {
        throw new NotFoundException(`Staff user ${staffId} not found`);
      }

      const task = await tx.staffTask.update({
        where: { id: taskId },
        data: {
          assignedStaffId: staffId,
          assignedStaffName: staffName || staffUser.fullName,
          taskStatus: 'ASSIGNED' as any,
        },
        include: {
          serviceRequest: {
            include: { items: true },
          },
        },
      });

      await tx.staffAssignment.create({
        data: {
          taskId,
          staffId,
          role: 'WAITER',
        },
      });

      return task;
    });
  }

  async getStaffStatus(staffId: string) {
    return this.prisma.staffStatus.findUnique({ where: { staffId } });
  }

  async getAllStaffStatuses() {
    return this.prisma.staffStatus.findMany();
  }
}
