import { Module } from '@nestjs/common';

import { AdminNotifyModule } from '../admin-notify/admin-notify.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuthThrottleGuard } from '../common/auth/auth-throttle.guard.js';
import { FamiliesModule } from '../families/families.module.js';
import { AdminPaymentsController } from './admin-payments.controller.js';
import { AdminPaymentsService } from './admin-payments.service.js';
import { PaymentAccountService } from './payment-account.service.js';
import { PlanPaymentController } from './plan-payment.controller.js';
import { PlanPaymentService } from './plan-payment.service.js';
import { SepayWebhookController } from './sepay-webhook.controller.js';
import { SepayWebhookService } from './sepay-webhook.service.js';
import { VietQrBanksService } from './vietqr-banks.service.js';

/**
 * Plan payments by VietQR bank transfer, confirmed by the SePay webhook or by the platform admin:
 * renewals and plan changes, the record of SePay transfers, and the receiving bank account.
 */
@Module({
  imports: [AdminNotifyModule, AuthModule, FamiliesModule],
  controllers: [PlanPaymentController, SepayWebhookController, AdminPaymentsController],
  providers: [
    PlanPaymentService,
    PaymentAccountService,
    SepayWebhookService,
    AdminPaymentsService,
    VietQrBanksService,
    AuthThrottleGuard,
  ],
  exports: [PlanPaymentService],
})
export class PaymentsModule {}
