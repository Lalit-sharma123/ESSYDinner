import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { OperationsService } from './operations.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RbacGuard } from '../common/guards/rbac.guard';
import { Roles } from '../common/decorators/roles.decorator';

@ApiTags('Restaurant Operations Dashboard')
@Controller('api/v1/operations')
@UseGuards(JwtAuthGuard, RbacGuard)
@Roles(Role.MANAGER, Role.RESTAURANT_OWNER, Role.ADMIN)
@ApiBearerAuth()
export class OperationsController {
  constructor(private readonly operationsService: OperationsService) {}

  @Get('dashboard/:restaurantId')
  @ApiOperation({ summary: 'Get Live KPIs and Operational Intelligence metrics' })
  async getLiveOperationsDashboard(@Param('restaurantId') restaurantId: string) {
    return this.operationsService.getLiveOperationsDashboard(restaurantId);
  }
}
