import { Body, Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Role, User } from '@prisma/client';
import { VipService } from './vip.service';
import { AddPreferenceDto, CreateVipProfileDto, RecordVipCheckInDto } from './dto/vip.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RbacGuard } from '../common/guards/rbac.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('VIP Customer Recognition')
@Controller('api/v1/vip')
@UseGuards(JwtAuthGuard, RbacGuard)
@ApiBearerAuth()
export class VipController {
  constructor(private readonly vipService: VipService) {}

  @Get('profile/:userId')
  @ApiOperation({ summary: 'Get complete VIP profile, preferences, and visit history' })
  async getVipProfile(@CurrentUser() currentUser: User, @Param('userId') userId: string) {
    return this.vipService.getVipProfile(userId, currentUser);
  }

  @Put('profile')
  @Roles(Role.STAFF, Role.MANAGER, Role.RESTAURANT_OWNER, Role.ADMIN)
  @ApiOperation({ summary: 'Create or update VIP customer profile' })
  async upsertVipProfile(@Body() dto: CreateVipProfileDto) {
    return this.vipService.upsertVipProfile(dto);
  }

  @Post('preference')
  @ApiOperation({ summary: 'Add customer preference (Seating, Diet, Drink, Staff)' })
  async addPreference(@CurrentUser() user: User, @Body() dto: AddPreferenceDto) {
    return this.vipService.addPreference(user.id, dto);
  }

  @Post('check-in')
  @Roles(Role.STAFF, Role.MANAGER, Role.RESTAURANT_OWNER, Role.ADMIN)
  @ApiOperation({ summary: 'Process customer check-in and trigger automated VIP recognition & staff alerts' })
  async recordVipArrivalAndRecognize(@Body() dto: RecordVipCheckInDto) {
    return this.vipService.recordVipArrivalAndRecognize(dto);
  }
}
