import { Body, Controller, Headers, HttpCode, Inject, Post } from '@nestjs/common';

import { SepayWebhookService } from './sepay-webhook.service.js';

/**
 * SePay calls this for every transaction on the linked bank account ("Có tiền vào", API Key
 * authentication). It authenticates with the webhook API key; the body is checked by the service,
 * not the global DTO pipe, so a field SePay adds later never makes the notice fail and retry.
 * SePay counts a delivery as done only on 200/201 with {"success": true}; some webhook setups
 * accept 201 only, so 201 is returned. Errors answer non-2xx so SePay retries.
 */
@Controller('payments/sepay')
export class SepayWebhookController {
  constructor(@Inject(SepayWebhookService) private readonly webhooks: SepayWebhookService) {}

  @Post('webhook')
  @HttpCode(201)
  async receive(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ): Promise<{ success: true }> {
    await this.webhooks.handle(authorization, body);
    return { success: true };
  }
}
