import {
  Controller,
  Post,
  Get,
  Param,
  Query,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { ServiceRequestService } from './service-request.service';
import { CreateServiceRequestDto } from './service-request.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Service Requests')
@Controller('api/v1/service-requests')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ServiceRequestController {
  constructor(private readonly serviceRequestService: ServiceRequestService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new service request from customer QR dining session' })
  @ApiResponse({ status: 201, description: 'Service request successfully created and assigned to staff.' })
  async createServiceRequest(@CurrentUser() user: User, @Body() dto: CreateServiceRequestDto) {
    return this.serviceRequestService.createServiceRequest({
      ...dto,
      customerId: user.id,
    });
  }

  @Get('my')
  @ApiOperation({ summary: 'Get active service requests for current dining session' })
  async getMyRequests(@CurrentUser() user: User, @Query('sessionId') sessionId?: string) {
    if (!sessionId) {
      throw new BadRequestException('sessionId query parameter is required');
    }
    return this.serviceRequestService.getMyRequests(sessionId, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get service request status by ID' })
  async getRequestById(@CurrentUser() user: User, @Param('id') id: string) {
    return this.serviceRequestService.getRequestById(id, user);
  }
}
