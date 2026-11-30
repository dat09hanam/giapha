import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';

import { AllowExpiredFamily } from '../common/auth/allow-expired-family.decorator.js';
import type { AuthRequest } from '../common/auth/auth.types.js';
import { FamilyAccessGuard } from '../common/auth/family-access.guard.js';
import { FamilyRoles } from '../common/auth/family-roles.decorator.js';
import { SessionAuthGuard } from '../common/auth/session-auth.guard.js';
import { FamilySlugPipe } from '../common/pipes/family-slug.pipe.js';
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreatePlanPaymentDto } from './plan-payment.dto.js';
import { PlanPaymentService, type PlanPaymentView } from './plan-payment.service.js';

/**
 * The clan head pays for the family plan by bank transfer: a renewal, or another plan. Open while
 * the plan has run out, so a lapsed family can still pay.
 */
@Controller('families/:slug/plan/payments')
@UseGuards(SessionAuthGuard, FamilyAccessGuard)
@FamilyRoles(UserRole.MEMBER_PLUS)
@AllowExpiredFamily()
export class PlanPaymentController {
  constructor(@Inject(PlanPaymentService) private readonly payments: PlanPaymentService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  create(
    @Param('slug', FamilySlugPipe) _slug: string,
    @Body() input: CreatePlanPaymentDto,
    @Req() request: AuthRequest,
  ): Promise<PlanPaymentView> {
    return this.payments.create(familyIdOf(request), input.planId);
  }

  @Get(':paymentId')
  @Header('Cache-Control', 'no-store')
  get(
    @Param('slug', FamilySlugPipe) _slug: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Req() request: AuthRequest,
  ): Promise<PlanPaymentView> {
    return this.payments.get({ familyId: familyIdOf(request) }, paymentId);
  }

  /** "Đã chuyển nhưng chưa thấy kích hoạt": asks the admin to check the transfer by hand. */
  @Post(':paymentId/report')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  report(
    @Param('slug', FamilySlugPipe) _slug: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Req() request: AuthRequest,
  ): Promise<PlanPaymentView> {
    return this.payments.report({ familyId: familyIdOf(request) }, paymentId);
  }
}

function familyIdOf(request: AuthRequest): string {
  if (!request.familyAccess)
    throw new UnauthorizedException('Bạn cần đăng nhập để thực hiện thao tác này.');
  return request.familyAccess.familyId;
}
