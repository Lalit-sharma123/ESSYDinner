import { Controller, Get, Patch, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Role, User } from '@prisma/client';
import { ServiceRequestService } from '../service-requests/service-request.service';
import { TaskStatusEnum, AssignStaffTaskDto } from '../service-requests/service-request.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RbacGuard } from '../common/guards/rbac.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Staff Tasks')
@Controller('api/v1/staff/tasks')
@UseGuards(JwtAuthGuard, RbacGuard)
@Roles(Role.STAFF, Role.MANAGER, Role.RESTAURANT_OWNER, Role.ADMIN)
@ApiBearerAuth()
export class StaffTaskController {
  constructor(private readonly serviceRequestService: ServiceRequestService) {}

  @Get()
  @ApiOperation({ summary: 'Get assigned tasks for restaurant staff' })
  async getStaffTasks(@Query('restaurantId') restaurantId?: string) {
    return this.serviceRequestService.getAllStaffTasks(restaurantId || 'rest_1');
  }

  @Get('all')
  @Roles(Role.MANAGER, Role.RESTAURANT_OWNER, Role.ADMIN)
  @ApiOperation({ summary: 'Get all live task queue for manager' })
  async getAllTasksManager(@Query('restaurantId') restaurantId?: string) {
    return this.serviceRequestService.getAllStaffTasks(restaurantId || 'rest_1');
  }

  @Patch(':id/accept')
  @ApiOperation({ summary: 'Accept a service request task' })
  async acceptTask(@Param('id') id: string, @CurrentUser() user: User) {
    return this.serviceRequestService.updateTaskStatus(id, TaskStatusEnum.ACCEPTED, user.id);
  }

  @Patch(':id/start')
  @ApiOperation({ summary: 'Start working on a service request task' })
  async startTask(@Param('id') id: string, @CurrentUser() user: User) {
    return this.serviceRequestService.updateTaskStatus(id, TaskStatusEnum.IN_PROGRESS, user.id);
  }

  @Patch(':id/complete')
  @ApiOperation({ summary: 'Complete a service request task' })
  async completeTask(@Param('id') id: string, @CurrentUser() user: User) {
    return this.serviceRequestService.updateTaskStatus(id, TaskStatusEnum.COMPLETED, user.id);
  }

  @Patch(':id/reject')
  @ApiOperation({ summary: 'Reject a service request task' })
  async rejectTask(@Param('id') id: string, @CurrentUser() user: User) {
    return this.serviceRequestService.updateTaskStatus(id, TaskStatusEnum.CANCELLED, user.id);
  }

  @Patch(':id/assign')
  @Roles(Role.MANAGER, Role.RESTAURANT_OWNER, Role.ADMIN)
  @ApiOperation({ summary: 'Assign a task to a specific staff member' })
  async assignTask(@Param('id') id: string, @Body() dto: AssignStaffTaskDto) {
    return this.serviceRequestService.assignTask(id, dto.assignedStaffId, dto.assignedStaffName);
  }

  @Patch(':id/reassign')
  @Roles(Role.MANAGER, Role.RESTAURANT_OWNER, Role.ADMIN)
  @ApiOperation({ summary: 'Reassign a task to another staff member' })
  async reassignTask(@Param('id') id: string, @Body() dto: AssignStaffTaskDto) {
    return this.serviceRequestService.assignTask(id, dto.assignedStaffId, dto.assignedStaffName);
  }
}
