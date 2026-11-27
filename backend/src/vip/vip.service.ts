import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../sockets/events.gateway';
import { AddPreferenceDto, CreateVipProfileDto, RecordVipCheckInDto } from './dto/vip.dto';

const PRIVILEGED_ROLES: Role[] = [
  Role.STAFF,
  Role.MANAGER,
  Role.RESTAURANT_OWNER,
  Role.ADMIN,
];

@Injectable()
export class VipService {
  constructor(
    private prisma: PrismaService,
    private eventsGateway: EventsGateway,
  ) {}

  async getVipProfile(userId: string, actor?: { id: string; role: Role }) {
    if (actor && !PRIVILEGED_ROLES.includes(actor.role) && actor.id !== userId) {
      throw new ForbiddenException('You can only view your own profile');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        role: true,
        membershipTier: true,
        rewardPoints: true,
        vipProfile: true,
        preferences: true,
        userAllergies: true,
        visitHistories: { orderBy: { visitDate: 'desc' }, take: 10 },
      },
    });

    if (!user) throw new NotFoundException('User not found');

    const { vipProfile, preferences, userAllergies, visitHistories, ...safeUser } = user;

    return {
      user: safeUser,
      vipProfile: vipProfile || null,
      preferences,
      allergies: userAllergies,
      visitHistories,
    };
  }

  async upsertVipProfile(dto: CreateVipProfileDto) {
    const user = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException('User not found');

    return this.prisma.vipProfile.upsert({
      where: { userId: dto.userId },
      create: {
        userId: dto.userId,
        tier: dto.tier || 'VIP',
        favoriteDish: dto.favoriteDish || '',
        favoriteTable: dto.favoriteTable || '',
        allergies: dto.allergies || '',
        specialRequests: dto.specialRequests || '',
      },
      update: {
        tier: dto.tier,
        favoriteDish: dto.favoriteDish,
        favoriteTable: dto.favoriteTable,
        allergies: dto.allergies,
        specialRequests: dto.specialRequests,
      },
    });
  }

  async addPreference(userId: string, dto: AddPreferenceDto) {
    return this.prisma.customerPreference.create({
      data: {
        userId,
        category: dto.category,
        preferenceKey: dto.preferenceKey,
        preferenceValue: dto.preferenceValue,
      },
    });
  }

  async recordVipArrivalAndRecognize(dto: RecordVipCheckInDto) {
    const profileData = await this.getVipProfile(dto.userId);
    const { user, preferences, allergies, visitHistories } = profileData;

    const vipProfile =
      profileData.vipProfile ??
      (await this.prisma.vipProfile.create({
        data: {
          userId: dto.userId,
          tier: user.membershipTier || 'STANDARD',
          visitCount: 0,
          lifetimeSpend: 0.0,
        },
      }));

    const visit = await this.prisma.visitHistory.create({
      data: {
        userId: dto.userId,
        restaurantId: dto.restaurantId,
        tableNumber: dto.tableNumber || 'Table 4',
        spendAmount: 0.0,
        notes: `Check-in Arrival - Table ${dto.tableNumber || '4'}`,
      },
    });

    await this.prisma.vipProfile.update({
      where: { userId: dto.userId },
      data: {
        visitCount: { increment: 1 },
      },
    });

    const isVip = ['VIP', 'GOLD', 'PLATINUM', 'PLATINUM_VIP'].includes(vipProfile.tier.toUpperCase());

    const vipAlert = {
      isVip,
      userId: user.id,
      customerName: user.fullName,
      email: user.email,
      phone: user.phone,
      tier: vipProfile.tier,
      visitCount: vipProfile.visitCount + 1,
      lifetimeSpend: vipProfile.lifetimeSpend,
      tableNumber: dto.tableNumber || 'Table 4',
      favoriteDish: vipProfile.favoriteDish,
      favoriteTable: vipProfile.favoriteTable,
      allergyAlerts: allergies.map((a) => a.allergenName).concat(vipProfile.allergies ? [vipProfile.allergies] : []),
      specialRequests: vipProfile.specialRequests,
      preferences,
      lastVisitDate: visitHistories[0]?.visitDate || new Date(),
      arrivedAt: new Date(),
    };

    this.eventsGateway.notifyVipArrived(dto.restaurantId, vipAlert);

    return {
      recognized: true,
      vipAlert,
      visitRecord: visit,
    };
  }
}
