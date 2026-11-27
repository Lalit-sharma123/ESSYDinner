import { Controller, ForbiddenException, Get, NotFoundException, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Role, User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Corporate Dining')
@Controller('api/v1/corporate')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CorporateController {
  constructor(private prisma: PrismaService) {}

  @Get('company/:id')
  @ApiOperation({ summary: 'Get Company Budget & Department Balances' })
  async getCompanyDetails(@CurrentUser() user: User, @Param('id') id: string) {
    if (user.role !== Role.ADMIN) {
      const membership = await this.prisma.corporateEmployee.findUnique({
        where: { userId: user.id },
      });
      if (!membership || membership.companyId !== id) {
        throw new ForbiddenException('You do not belong to this corporate organization');
      }
    }

    const company = await this.prisma.company.findUnique({
      where: { id },
      include: {
        departments: true,
        employees: true,
        approvals: true,
      },
    });

    if (!company) {
      throw new NotFoundException(`Company ${id} not found`);
    }

    return company;
  }
}
