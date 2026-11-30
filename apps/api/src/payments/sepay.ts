import { randomInt, timingSafeEqual } from 'node:crypto';

import { z } from 'zod';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;

/** A new payment code: the prefix, then 8 characters without look-alikes (0/O, 1/I/L). */
export function generatePaymentCode(prefix: string): string {
  let code = prefix;
  for (let index = 0; index < CODE_LENGTH; index += 1) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Finds the first payment code in a bank transfer's texts (SePay's recognised `code`, then the
 * content, then the full bank description); banks may change case or add words around it.
 */
export function findPaymentCode(
  prefix: string,
  ...texts: ReadonlyArray<string | null | undefined>
): string | null {
  const pattern = new RegExp(`${prefix}[A-Z0-9]{${CODE_LENGTH}}`);
  for (const text of texts) {
    const match = text ? pattern.exec(text.toUpperCase()) : null;
    if (match) return match[0];
  }
  return null;
}

/** Checks SePay's `Authorization: Apikey <key>` header without leaking timing. */
export function isSepayAuthorized(header: string | undefined, apiKey: string): boolean {
  const match = /^apikey\s+(.+)$/i.exec(header?.trim() ?? '');
  const given = Buffer.from(match?.[1]?.trim() ?? '');
  const expected = Buffer.from(apiKey);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** An optional text field, trimmed and cut to the column's length; blank becomes null. */
function optionalText(maxLength: number) {
  // Optional before the transform, so a field SePay leaves out is read as null, not refused.
  return z
    .unknown()
    .optional()
    .transform((value) =>
      typeof value === 'string' && value.trim() ? value.trim().slice(0, maxLength) : null,
    );
}

/** The largest amount a column of type INT holds. */
const MAX_AMOUNT = 2_147_483_647;

/** The fields of SePay's transaction webhook this app relies on; others are ignored. */
export const sepayWebhookSchema = z.object({
  id: z.union([z.number().int().positive(), z.string().regex(/^[1-9]\d{0,30}$/)]).transform(String),
  transferType: z.string().transform((value) => value.trim().toLowerCase()),
  transferAmount: z.coerce.number().int().nonnegative().max(MAX_AMOUNT),
  gateway: optionalText(100),
  accountNumber: optionalText(40),
  transactionDate: optionalText(40),
  code: optionalText(100),
  content: optionalText(500),
  description: optionalText(1000),
  referenceCode: optionalText(100),
});

export type SepayWebhook = z.infer<typeof sepayWebhookSchema>;

/** A VietQR image for the transfer, filled with account, amount and content. */
export function vietQrUrl(input: {
  bank: string;
  accountNumber: string;
  accountName: string | null;
  amount: number;
  content: string;
}): string {
  const query = new URLSearchParams({
    acc: input.accountNumber,
    bank: input.bank,
    amount: String(input.amount),
    des: input.content,
    template: 'compact',
  });
  if (input.accountName) query.set('holder', input.accountName);
  return `https://vietqr.app/img?${query.toString()}`;
}
