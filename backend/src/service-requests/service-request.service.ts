import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { ServiceRequestRepository } from './service-request.repository';
import { CreateServiceRequestDto, TaskStatusEnum } from './service-request.dto';
import { EventsGateway } from '../sockets/events.gateway';

const PRIVILEGED_ROLES: Role[] = [
  Role.STAFF,
  Role.MANAGER,
  Role.RESTAURANT_OWNER,
  Role.ADMIN,
];

const ALLOWED_TRANSITIONS: Record<TaskStatusEnum, TaskStatusEnum[]> = {
  [TaskStatusEnum.PENDING]: [
    TaskStatusEnum.ASSIGNED,
    TaskStatusEnum.ACCEPTED,
    TaskStatusEnum.IN_PROGRESS,
    TaskStatusEnum.CANCELLED,
  ],
  [TaskStatusEnum.ASSIGNED]: [
    TaskStatusEnum.ACCEPTED,
    TaskStatusEnum.IN_PROGRESS,
    TaskStatusEnum.CANCELLED,
  ],
  [TaskStatusEnum.ACCEPTED]: [
    TaskStatusEnum.IN_PROGRESS,
    TaskStatusEnum.READY_TO_SERVE,
    TaskStatusEnum.COMPLETED,
    TaskStatusEnum.CANCELLED,
  ],
  [TaskStatusEnum.IN_PROGRESS]: [
    TaskStatusEnum.READY_TO_SERVE,
    TaskStatusEnum.COMPLETED,
    TaskStatusEnum.CANCELLED,
  ],
  [TaskStatusEnum.READY_TO_SERVE]: [
    TaskStatusEnum.COMPLETED,
    TaskStatusEnum.CANCELLED,
  ],
  [TaskStatusEnum.COMPLETED]: [],
  [TaskStatusEnum.CANCELLED]: [],
};

@Injectable()
export class ServiceRequestService {
  constructor(
    private repository: ServiceRequestRepository,
    private eventsGateway: EventsGateway,
  ) {}

  async createServiceRequest(dto: CreateServiceRequestDto) {
    const result = await this.repository.createServiceRequest(dto);
    const restaurantId = result.request.restaurantId || dto.restaurantId || 'rest_1';

    this.eventsGateway.server?.to(`restaurant_${restaurantId}`).emit('service_request_created', result.request);
    this.eventsGateway.server?.to(`session_${dto.diningSessionId}`).emit('service_request_created', result.request);
    this.eventsGateway.server?.to(`restaurant_${restaurantId}`).emit('staff_task_assigned', result.task);
    this.eventsGateway.notifyDashboardUpdated(restaurantId, { type: 'SERVICE_REQUEST_NEW', data: result.request });

    return result;
  }

  async getMyRequests(sessionId: string, actor?: { id: string; role: Role }) {
    if (actor && !PRIVILEGED_ROLES.includes(actor.role)) {
      const session = await this.repository.getSessionById(sessionId);
      if (!session) {
        throw new NotFoundException(`Dining session ${sessionId} not found`);
      }
      if (session.userId !== actor.id) {
        throw new ForbiddenException('You do not have access to this dining session');
      }
    }
    return this.repository.getMyRequests(sessionId);
  }

  async getRequestById(id: string, actor?: { id: string; role: Role }) {
    const req = await this.repository.getRequestById(id);
    if (!req) {
      throw new NotFoundException(`Service request with ID ${id} not found`);
    }
    if (actor && !PRIVILEGED_ROLES.includes(actor.role) && req.customerId && req.customerId !== actor.id) {
      throw new ForbiddenException('You do not have access to this service request');
    }
    return req;
  }

  async getAllStaffTasks(restaurantId = 'rest_1') {
    return this.repository.getAllStaffTasks(restaurantId);
  }

  async updateTaskStatus(taskId: string, status: TaskStatusEnum, changedBy = 'STAFF') {
    const existingTask = await this.repository.getTaskById(taskId);
    if (!existingTask) {
      throw new NotFoundException(`Task with ID ${taskId} not found`);
    }

    const currentStatus = existingTask.taskStatus as unknown as TaskStatusEnum;
    if (currentStatus !== status && !ALLOWED_TRANSITIONS[currentStatus]?.includes(status)) {
      throw new BadRequestException(`Invalid task transition from ${currentStatus} to ${status}`);
    }

    const updatedTask = await this.repository.updateTaskStatus(taskId, status, changedBy);
    if (!updatedTask) {
      throw new NotFoundException(`Task with ID ${taskId} not found`);
    }

    const restaurantId = updatedTask.restaurantId || 'rest_1';
    const sessionId = updatedTask.serviceRequest.sessionId;

    const eventName =
      status === TaskStatusEnum.ACCEPTED ? 'staff_task_accepted' :
      status === TaskStatusEnum.IN_PROGRESS ? 'staff_task_started' :
      status === TaskStatusEnum.COMPLETED ? 'staff_task_completed' : 'service_request_updated';

    this.eventsGateway.server?.to(`restaurant_${restaurantId}`).emit(eventName, updatedTask);
    this.eventsGateway.server?.to(`session_${sessionId}`).emit('service_request_updated', updatedTask.serviceRequest);
    this.eventsGateway.notifyDashboardUpdated(restaurantId, { type: 'TASK_STATUS_CHANGED', data: updatedTask });

    return updatedTask;
  }

  async assignTask(taskId: string, staffId: string, staffName = 'Assigned Waiter') {
    const task = await this.repository.assignTask(taskId, staffId, staffName);
    const restaurantId = task.restaurantId || 'rest_1';

    this.eventsGateway.server?.to(`restaurant_${restaurantId}`).emit('staff_task_assigned', task);
    this.eventsGateway.server?.to(`session_${task.serviceRequest.sessionId}`).emit('service_request_updated', task.serviceRequest);

    return task;
  }
}
