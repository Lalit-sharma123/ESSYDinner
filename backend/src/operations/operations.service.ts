import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TableStatus } from '@prisma/client';

@Injectable()
export class OperationsService {
  constructor(private prisma: PrismaService) {}

  async getLiveOperationsDashboard(restaurantId: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
    });
    if (!restaurant) {
      throw new NotFoundException(`Restaurant ${restaurantId} not found`);
    }

    const tables = await this.prisma.restaurantTable.findMany({
      where: { restaurantId },
    });

    const totalTables = tables.length;
    const occupiedTables = tables.filter(
      (t) => t.status === TableStatus.DINING || t.status === TableStatus.RESERVED,
    ).length;
    const cleaningTables = tables.filter((t) => t.status === TableStatus.CLEANING).length;
    const availableTables = Math.max(0, totalTables - occupiedTables - cleaningTables);
    const occupancyPercent = totalTables > 0 ? Math.round((occupiedTables / totalTables) * 100) : 0;

    const activeOrders = await this.prisma.diningOrderItem.findMany({
      where: {
        session: { restaurantId },
        status: { in: ['PLACED', 'PREPARING'] },
      },
    });
    const kitchenLoadPercent = Math.min(100, Math.round((activeOrders.length / 20) * 100));

    const todayStr = new Date().toISOString().split('T')[0];
    const todayBookings = await this.prisma.booking.findMany({
      where: {
        restaurantId,
        bookingDate: todayStr,
      },
    });

    const reservationsToday = todayBookings.filter(
      (b) => b.status === 'CONFIRMED' || b.status === 'COMPLETED',
    ).length;
    const noShows = todayBookings.filter((b) => b.status === 'NO_SHOW').length;
    const cancelled = todayBookings.filter((b) => b.status === 'CANCELLED').length;

    const noShowRate =
      todayBookings.length > 0 ? Math.round((noShows / todayBookings.length) * 100) : 0;
    const cancellationRate =
      todayBookings.length > 0 ? Math.round((cancelled / todayBookings.length) * 100) : 0;

    const activeWaitlist = await this.prisma.waitlistEntry.findMany({
      where: { restaurantId, status: 'QUEUED' },
    });
    const avgWaitTimeMins =
      activeWaitlist.length > 0
        ? Math.round(
            activeWaitlist.reduce((sum, entry) => sum + entry.estWaitMins, 0) /
              activeWaitlist.length,
          )
        : 0;

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const todaySessions = await this.prisma.diningSession.findMany({
      where: {
        restaurantId,
        createdAt: { gte: todayStart },
      },
    });

    const todayRevenue = Math.round(
      todaySessions.reduce((sum, s) => sum + s.total, 0) * 100,
    ) / 100;

    const weekStart = new Date(todayStart);
    weekStart.setUTCDate(weekStart.getUTCDate() - 7);
    const weekSessions = await this.prisma.diningSession.findMany({
      where: {
        restaurantId,
        createdAt: { gte: weekStart },
      },
    });
    const revenueThisWeek = Math.round(
      weekSessions.reduce((sum, s) => sum + s.total, 0) * 100,
    ) / 100;

    const totalGuests = todayBookings.reduce((sum, b) => sum + b.partySize, 0);
    const avgSpendPerGuest =
      totalGuests > 0 ? Math.round((todayRevenue / totalGuests) * 100) / 100 : 0;

    const topMenuItems = await this.prisma.diningOrderItem.groupBy({
      by: ['itemName'],
      where: { session: { restaurantId } },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 3,
    });

    const parkingLots = await this.prisma.parkingLot.findMany({
      where: { restaurantId },
      include: { slots: true },
    });
    const totalParkingSlots = parkingLots.reduce((sum, l) => sum + l.slots.length, 0);
    const occupiedParkingSlots = parkingLots.reduce(
      (sum, l) => sum + l.slots.filter((s) => s.state !== 'Available').length,
      0,
    );
    const parkingUtilizationPercent =
      totalParkingSlots > 0 ? Math.round((occupiedParkingSlots / totalParkingSlots) * 100) : 0;

    return {
      restaurantId,
      timestamp: new Date(),
      tables: {
        total: totalTables,
        occupied: occupiedTables,
        cleaning: cleaningTables,
        available: availableTables,
        occupancyPercent,
      },
      kitchen: {
        activeOrdersCount: activeOrders.length,
        kitchenLoadPercent,
      },
      todayMetrics: {
        reservationsCount: reservationsToday,
        walkInsCount: activeWaitlist.length,
        waitlistQueueLength: activeWaitlist.length,
        avgWaitTimeMins,
        avgDiningTimeMins: 0,
        todayRevenue,
        revenueThisWeek,
        noShowRate,
        cancellationRate,
      },
      customerSatisfaction: {
        rating: restaurant.rating,
        avgSpendPerGuest,
        topDishes: topMenuItems.map((m) => m.itemName),
      },
      parking: {
        totalSlots: totalParkingSlots,
        occupiedSlots: occupiedParkingSlots,
        utilizationPercent: parkingUtilizationPercent,
      },
    };
  }
}
