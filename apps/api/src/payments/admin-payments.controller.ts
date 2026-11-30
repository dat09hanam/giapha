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
  Put,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';

import { AuthThrottleGuard } from '../common/auth/auth-throttle.guard.js';
import type { AuthRequest } from '../common/auth/auth.types.js';
import { PlatformAdminGuard } from '../common/auth/platform-admin.guard.js';
import { SessionAuthGuard } from '../common/auth/session-auth.guard.js';
import {
  AdminPaymentsService,
  type AdminPaymentsOverview,
  type AdminPlanPayment,
  type AdminSepayTransfer,
} from './admin-payments.service.js';
import { PaymentAccountService, type PaymentAccountView } from './payment-account.service.js';
/* eslint-disable @typescript-eslint/consistent-type-imports -- DTO classes are read at runtime by the validation pipe */
import {
  ConfirmPlanPaymentDto,
  RejectPlanPaymentDto,
  UpdatePaymentAccountDto,
} from './plan-payment.dto.js';
/* eslint-enable @typescript-eslint/consistent-type-imports */
import { VietQrBanksService, type VietQrBank } from './vietqr-banks.service.js';

/** The platform admin's "Thanh toán" tab: plan payments, SePay transfers, receiving account. */
@Controller('admin/payments')
@UseGuards(SessionAuthGuard, PlatformAdminGuard)
export class AdminPaymentsController {
  constructor(
    @Inject(AdminPaymentsService) private readonly payments: AdminPaymentsService,
    @Inject(PaymentAccountService) private readonly accounts: PaymentAccountService,
    @Inject(VietQrBanksService) private readonly vietQrBanks: VietQrBanksService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  overview(): Promise<AdminPaymentsOverview> {
    return this.payments.overview();
  }

  /** The VietQR bank directory for the receiving-account picker. */
  @Get('banks')
  @Header('Cache-Control', 'private, max-age=3600')
  async banks(): Promise<{ banks: VietQrBank[] }> {
    return { banks: await this.vietQrBanks.list() };
  }

  @Post(':paymentId/confirm')
  @HttpCode(200)
  confirm(
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() input: ConfirmPlanPaymentDto,
    @Req() request: AuthRequest,
  ): Promise<AdminPlanPayment> {
    return this.payments.confirm(adminIdOf(request), paymentId, input);
  }

  @Post(':paymentId/reject')
  @HttpCode(200)
  reject(
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() input: RejectPlanPaymentDto,
    @Req() request: AuthRequest,
  ): Promise<AdminPlanPayment> {
    return this.payments.reject(adminIdOf(request), paymentId, input);
  }

  @Post('transfers/:transferId/resolve')
  @HttpCode(200)
  resolveTransfer(
    @Param('transferId', ParseUUIDPipe) transferId: string,
    @Req() request: AuthRequest,
  ): Promise<AdminSepayTransfer> {
    return this.payments.resolveTransfer(adminIdOf(request), transferId);
  }

  /** Checks the admin's password, so it is throttled like sign-in. */
  @Put('account')
  @UseGuards(AuthThrottleGuard)
  saveAccount(
    @Body() input: UpdatePaymentAccountDto,
    @Req() request: AuthRequest,
  ): Promise<PaymentAccountView> {
    return this.accounts.save(adminIdOf(request), input);
  }
}

function adminIdOf(request: AuthRequest): string {
  if (!request.auth)
    throw new UnauthorizedException('Bạn cần đăng nhập để thực hiện thao tác này.');
  return request.auth.userId;
}
