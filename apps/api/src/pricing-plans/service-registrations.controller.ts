import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';

import { GoogleIdTokenVerifier } from '../auth/google-id-token.js';
import { AuthThrottleGuard } from '../common/auth/auth-throttle.guard.js';
import { PlatformAdminGuard } from '../common/auth/platform-admin.guard.js';
import { SessionAuthGuard } from '../common/auth/session-auth.guard.js';
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import {
  CreateServiceRegistrationDto,
  UpdateServiceRegistrationDto,
} from './service-registration.dto.js';
import { PlanPaymentService, type PlanPaymentView } from '../payments/plan-payment.service.js';
import {
  ServiceRegistrationsService,
  type ServiceRegistrationCreated,
  type ServiceRegistrationResponse,
  type SignupPaymentView,
} from './service-registrations.service.js';

@Controller('service-registrations')
export class ServiceRegistrationsController {
  constructor(
    @Inject(ServiceRegistrationsService)
    private readonly registrations: ServiceRegistrationsService,
    @Inject(PlanPaymentService) private readonly payments: PlanPaymentService,
    @Inject(GoogleIdTokenVerifier) private readonly google: GoogleIdTokenVerifier,
  ) {}

  /** Public sign-up form; answers with the transfer to make when the plan can be paid online. */
  @Post()
  @UseGuards(AuthThrottleGuard)
  async create(@Body() input: CreateServiceRegistrationDto): Promise<ServiceRegistrationCreated> {
    // Step 2's Google account is verified here, so only a real one is kept as the clan head.
    const google = input.googleCredential ? await this.google.verify(input.googleCredential) : null;
    return this.registrations.create(input, google);
  }

  /**
   * The visitor went back from the payment step and corrected the sign-up. Public like the
   * payment poll: the random registration id is the capability.
   */
  @Put(':id')
  @UseGuards(AuthThrottleGuard)
  async edit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CreateServiceRegistrationDto,
  ): Promise<ServiceRegistrationCreated> {
    const google = input.googleCredential ? await this.google.verify(input.googleCredential) : null;
    return this.registrations.create(input, google, id);
  }

  /** The terms ticked on the payment step, before the transfer is shown. */
  @Post(':id/consent')
  @UseGuards(AuthThrottleGuard)
  @HttpCode(204)
  consent(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.registrations.consent(id);
  }

  /**
   * The visitor's sign-up transfer, polled by the form's payment step. Public: the registration
   * and payment ids (both random UUIDs, known only to the visitor) are the capability, and the
   * answer holds no personal details beyond the family's logins, answered once when it opens.
   */
  @Get(':id/payments/:paymentId')
  @Header('Cache-Control', 'no-store')
  payment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ): Promise<SignupPaymentView> {
    return this.registrations.signupPayment(id, paymentId);
  }

  /** "Báo quản trị viên kiểm tra" from the payment step; asking again changes nothing. */
  @Post(':id/payments/:paymentId/report')
  @UseGuards(AuthThrottleGuard)
  @HttpCode(200)
  reportPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ): Promise<PlanPaymentView> {
    return this.payments.report({ registrationId: id }, paymentId);
  }

  @Get()
  @UseGuards(SessionAuthGuard, PlatformAdminGuard)
  @Header('Cache-Control', 'no-store')
  list(): Promise<ServiceRegistrationResponse[]> {
    return this.registrations.listAll();
  }

  @Post('seen')
  @UseGuards(SessionAuthGuard, PlatformAdminGuard)
  @HttpCode(204)
  markSeen(): Promise<void> {
    return this.registrations.markAllSeen();
  }

  @Patch(':id')
  @UseGuards(SessionAuthGuard, PlatformAdminGuard)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateServiceRegistrationDto,
  ): Promise<ServiceRegistrationResponse> {
    return this.registrations.update(id, input);
  }

  @Delete(':id')
  @UseGuards(SessionAuthGuard, PlatformAdminGuard)
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.registrations.remove(id);
  }
}
