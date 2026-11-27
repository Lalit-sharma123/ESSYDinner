import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ParkingService } from './parking.service';
import { CreateParkingLotDto, CreateParkingSlotDto, UpdateParkingSlotStateDto } from './dto/parking.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RbacGuard } from '../common/guards/rbac.guard';
import { Roles } from '../common/decorators/roles.decorator';

@ApiTags('Live Parking Availability')
@Controller('api/v1/parking')
@UseGuards(JwtAuthGuard, RbacGuard)
@ApiBearerAuth()
export class ParkingController {
  constructor(private readonly parkingService: ParkingService) {}

  @Post('lots')
  @Roles(Role.MANAGER, Role.RESTAURANT_OWNER, Role.ADMIN)
  @ApiOperation({ summary: 'Create a new parking lot for a restaurant' })
  async createParkingLot(@Body() dto: CreateParkingLotDto) {
    return this.parkingService.createParkingLot(dto);
  }

  @Get('restaurant/:restaurantId')
  @ApiOperation({ summary: 'Get live parking lot summary and slot states' })
  async getParkingLots(@Param('restaurantId') restaurantId: string) {
    return this.parkingService.getParkingLots(restaurantId);
  }

  @Post('slots')
  @Roles(Role.STAFF, Role.MANAGER, Role.RESTAURANT_OWNER, Role.ADMIN)
  @ApiOperation({ summary: 'Add a new parking slot to a lot' })
  async addParkingSlot(@Body() dto: CreateParkingSlotDto) {
    return this.parkingService.addParkingSlot(dto);
  }

  @Patch('slots/:id/state')
  @Roles(Role.STAFF, Role.MANAGER, Role.RESTAURANT_OWNER, Role.ADMIN)
  @ApiOperation({ summary: 'Update state of a parking slot (Available, Occupied, Reserved, EV_Charging, VIP)' })
  async updateSlotState(@Param('id') slotId: string, @Body() dto: UpdateParkingSlotStateDto) {
    return this.parkingService.updateSlotState(slotId, dto);
  }
}
