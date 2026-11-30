import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRole } from '@prisma/client';

import { verifyPassword } from '../auth/password.js';
import { PrismaService } from '../database/prisma.service.js';
import type { UpdatePaymentAccountDto } from './plan-payment.dto.js';

const ROW_ID = 1;

/** Where clan heads send the money; the account SePay watches. */
export type BankAccount = { bank: string; accountNumber: string; accountName: string | null };

/** `database`: saved by the admin; `env`: the SEPAY_BANK / SEPAY_ACCOUNT_* fallback. */
export type PaymentAccountSource = 'database' | 'env' | 'unset';

/** The receiving account and the SePay setup as the platform admin sees them. */
export type PaymentAccountView = {
  bank: string | null;
  accountNumber: string | null;
  accountName: string | null;
  source: PaymentAccountSource;
  /** True when SEPAY_WEBHOOK_API_KEY is set, so transfers are confirmed automatically. */
  webhookReady: boolean;
  /** The payment code prefix to set in SePay ("Cấu trúc mã thanh toán"). */
  codePrefix: string;
};

/**
 * The bank account clan heads transfer to. The account the admin saves on the "Thanh toán" tab
 * wins; the SEPAY_BANK / SEPAY_ACCOUNT_* variables are the fallback so existing deployments keep
 * working until one is saved.
 */
@Injectable()
export class PaymentAccountService {
  private readonly logger = new Logger(PaymentAccountService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  /** The account to show on a transfer, or null when none is configured. */
  async resolve(): Promise<BankAccount | null> {
    return (await this.read()).account;
  }

  get webhookReady(): boolean {
    return Boolean(this.config.get<string>('SEPAY_WEBHOOK_API_KEY'));
  }

  /** Leading letters of every payment code; must match the prefix set in SePay. */
  get codePrefix(): string {
    return this.config.getOrThrow<string>('SEPAY_CODE_PREFIX');
  }

  async describe(): Promise<PaymentAccountView> {
    const { account, source } = await this.read();
    return {
      bank: account?.bank ?? null,
      accountNumber: account?.accountNumber ?? null,
      accountName: account?.accountName ?? null,
      source,
      webhookReady: this.webhookReady,
      codePrefix: this.codePrefix,
    };
  }

  /**
   * Saves the receiving account. Money follows this account, so the admin confirms with their own
   * password, as a stolen session alone must not be enough to redirect payments.
   */
  async save(adminUserId: string, input: UpdatePaymentAccountDto): Promise<PaymentAccountView> {
    const admin = await this.prisma.user.findFirst({
      where: { id: adminUserId, role: UserRole.ADMIN, familyId: null, deletedAt: null },
      select: { passwordHash: true },
    });
    if (!admin) throw new NotFoundException('Không tìm thấy tài khoản quản trị.');
    if (!(await verifyPassword(input.currentPassword, admin.passwordHash))) {
      throw new BadRequestException('Mật khẩu hiện tại không đúng.');
    }
    const data = {
      bank: input.bank.trim(),
      accountNumber: input.accountNumber.trim().toUpperCase(),
      accountName: input.accountName.trim().toUpperCase(),
      updatedById: adminUserId,
    };
    await this.prisma.paymentAccount.upsert({
      where: { id: ROW_ID },
      create: { id: ROW_ID, ...data },
      update: data,
    });
    // Who changed it, never the account itself.
    this.logger.log(`Receiving bank account changed by admin ${adminUserId}.`);
    return this.describe();
  }

  private async read(): Promise<{ account: BankAccount | null; source: PaymentAccountSource }> {
    const row = await this.prisma.paymentAccount.findUnique({
      where: { id: ROW_ID },
      select: { bank: true, accountNumber: true, accountName: true },
    });
    if (row) return { account: row, source: 'database' };
    const bank = this.config.get<string>('SEPAY_BANK');
    const accountNumber = this.config.get<string>('SEPAY_ACCOUNT_NUMBER');
    if (!bank || !accountNumber) return { account: null, source: 'unset' };
    return {
      account: {
        bank,
        accountNumber,
        accountName: this.config.get<string>('SEPAY_ACCOUNT_NAME') ?? null,
      },
      source: 'env',
    };
  }
}
