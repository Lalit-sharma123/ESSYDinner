import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookingDto } from './dto/booking.dto';
import { QrGeneratorService } from '../qr-dining/qr-generator.service';

@Injectable()
export class BookingsService {
  constructor(
    private prisma: PrismaService,
    private qrGeneratorService: QrGeneratorService,
  ) {}

  async createBooking(userId: string, dto: CreateBookingDto) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: dto.restaurantId },
    });
    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    const existingDuplicate = await this.prisma.booking.findFirst({
      where: {
        userId,
        restaurantId: dto.restaurantId,
        bookingDate: dto.bookingDate,
        timeSlot: dto.timeSlot,
        status: 'CONFIRMED',
      },
    });
    if (existingDuplicate) {
      throw new BadRequestException('You already have a confirmed reservation for this time slot');
    }

    const availableTable = await this.prisma.restaurantTable.findFirst({
      where: {
        restaurantId: dto.restaurantId,
        status: 'AVAILABLE',
        capacity: { gte: dto.partySize },
      },
      orderBy: { capacity: 'asc' },
    });

    const assignedTableNumber = availableTable?.tableNumber || 'Table 1';

    const booking = await this.prisma.booking.create({
      data: {
        userId,
        restaurantId: dto.restaurantId,
        partySize: dto.partySize,
        bookingDate: dto.bookingDate,
        timeSlot: dto.timeSlot,
        seatingArea: dto.seatingArea || 'Main Dining',
        discountPercent: restaurant.maxDiscountPercent,
        qrCodeData: '',
      },
      include: {
        restaurant: true,
      },
    });

    const qrResult = await this.qrGeneratorService.generateEncryptedQr({
      bookingId: booking.id,
      tableNumber: assignedTableNumber,
      ttlMinutes: 240,
    });

    return {
      ...booking,
      assignedTable: assignedTableNumber,
      qrCodeData: qrResult.encryptedQr,
    };
  }

  async getUserBookings(userId: string) {
    return this.prisma.booking.findMany({
      where: { userId },
      include: { restaurant: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async cancelBooking(bookingId: string, userId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, userId },
    });
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    if (booking.status === 'CANCELLED') {
      throw new BadRequestException('Booking is already cancelled');
    }
    if (booking.status === 'COMPLETED') {
      throw new BadRequestException('Completed bookings cannot be cancelled');
    }

    return this.prisma.booking.update({
      where: { id: bookingId },
      data: { status: 'CANCELLED' },
    });
  }
}
