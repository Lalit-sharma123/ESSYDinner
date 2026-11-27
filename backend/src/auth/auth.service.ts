import {
  Injectable,
  BadRequestException,
  UnauthorizedException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { LoginDto, RegisterDto, PhoneOtpDto, RequestOtpDto } from './dto/auth.dto';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

@Injectable()
export class AuthService {
  private static readonly OTP_TTL_SECONDS = 300;
  private static readonly MAX_OTP_ATTEMPTS = 5;

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private redis: RedisService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: dto.email }, { phone: dto.phone }],
      },
    });

    if (existing) {
      throw new BadRequestException('User with this email or phone already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        phone: dto.phone,
        fullName: dto.fullName,
        passwordHash,
      },
    });

    const token = this.generateToken(user.id, user.email, user.role);
    return {
      user: this.sanitizeUser(user),
      accessToken: token,
    };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isMatch = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const token = this.generateToken(user.id, user.email, user.role);
    return {
      user: this.sanitizeUser(user),
      accessToken: token,
    };
  }

  async requestPhoneOtp(dto: RequestOtpDto) {
    const normalizedPhone = dto.phone.trim();
    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpKey = `auth:otp:code:${normalizedPhone}`;
    const attemptsKey = `auth:otp:attempts:${normalizedPhone}`;

    const stored = await this.redis.set(otpKey, otp, AuthService.OTP_TTL_SECONDS);
    if (!stored) {
      throw new ServiceUnavailableException('OTP service temporarily unavailable');
    }
    await this.redis.set(attemptsKey, '0', AuthService.OTP_TTL_SECONDS);

    return {
      success: true,
      message: 'Verification code dispatched',
      expiresInSeconds: AuthService.OTP_TTL_SECONDS,
    };
  }

  async verifyPhoneOtp(dto: PhoneOtpDto) {
    const normalizedPhone = dto.phone.trim();
    const otpKey = `auth:otp:code:${normalizedPhone}`;
    const attemptsKey = `auth:otp:attempts:${normalizedPhone}`;

    const expectedOtp = await this.redis.get(otpKey);
    if (!expectedOtp) {
      throw new BadRequestException('OTP expired or not requested');
    }

    const currentAttempts = parseInt((await this.redis.get(attemptsKey)) || '0', 10);
    if (currentAttempts >= AuthService.MAX_OTP_ATTEMPTS) {
      await this.redis.del(otpKey);
      throw new UnauthorizedException('Maximum OTP verification attempts exceeded');
    }

    const providedBuf = Buffer.from(dto.otp.trim());
    const expectedBuf = Buffer.from(expectedOtp);
    const isValid =
      providedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(providedBuf, expectedBuf);

    if (!isValid) {
      await this.redis.set(
        attemptsKey,
        String(currentAttempts + 1),
        AuthService.OTP_TTL_SECONDS,
      );
      throw new BadRequestException('Invalid OTP code');
    }

    await this.redis.del(otpKey);
    await this.redis.del(attemptsKey);

    let user = await this.prisma.user.findUnique({
      where: { phone: normalizedPhone },
    });

    if (!user) {
      const randomSecret = crypto.randomBytes(32).toString('hex');
      const passwordHash = await bcrypt.hash(randomSecret, 10);
      user = await this.prisma.user.create({
        data: {
          phone: normalizedPhone,
          email: `${normalizedPhone.replace(/[^0-9]/g, '')}@otp.dinereserve.com`,
          fullName: 'Guest User',
          passwordHash,
        },
      });
    }

    const token = this.generateToken(user.id, user.email, user.role);
    return {
      user: this.sanitizeUser(user),
      accessToken: token,
    };
  }

  private sanitizeUser(user: {
    id: string;
    email: string;
    phone?: string;
    fullName: string;
    role: string;
    membershipTier: string;
    rewardPoints?: number;
  }) {
    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      role: user.role,
      membershipTier: user.membershipTier,
      rewardPoints: user.rewardPoints,
    };
  }

  private generateToken(userId: string, email: string, role: string) {
    return this.jwtService.sign({
      sub: userId,
      email,
      role,
    });
  }
}
