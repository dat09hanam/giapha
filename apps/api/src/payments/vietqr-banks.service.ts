import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

/** A bank in the VietQR directory, as the receiving-account picker lists it. */
export type VietQrBank = {
  /** The 6-digit NAPAS BIN. */
  bin: string;
  /** VietQR's bank code, e.g. VCB or ICB. */
  code: string;
  /** The everyday name, e.g. Vietcombank; this is what the receiving account stores. */
  shortName: string;
  /** The full legal name. */
  name: string;
};

const BANKS_URL = 'https://api.vietqr.io/v2/banks';
const CACHE_MS = 24 * 60 * 60 * 1000;
/** After a failed refresh the last good list is served again for this long before retrying. */
const STALE_RETRY_MS = 5 * 60 * 1000;

/** A provider label made safe to show: no control or format characters, one space, cut to size. */
function cleanLabel(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\p{Cf}/gu, '')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/** Keeps the well-formed banks of VietQR's answer, one per BIN, sorted by short name. */
export function normalizeVietQrBanks(value: unknown): VietQrBank[] {
  if (!Array.isArray(value)) return [];
  const byBin = new Map<string, VietQrBank>();
  for (const candidate of value as Array<Record<string, unknown> | null>) {
    const rawBin = candidate?.bin;
    const bin =
      typeof rawBin === 'string' || typeof rawBin === 'number' ? String(rawBin).trim() : '';
    const name = cleanLabel(candidate?.name, 120);
    const shortName = cleanLabel(candidate?.shortName, 20) || name.slice(0, 20);
    if (!/^\d{6}$/.test(bin) || !name || byBin.has(bin)) continue;
    byBin.set(bin, { bin, code: cleanLabel(candidate?.code, 20), shortName, name });
  }
  return [...byBin.values()].sort(
    (left, right) =>
      left.shortName.localeCompare(right.shortName, 'vi', { sensitivity: 'base' }) ||
      left.bin.localeCompare(right.bin),
  );
}

/**
 * The VietQR bank directory for the receiving-account picker, kept for a day. When VietQR is
 * unreachable the last good list is served; with none yet the admin is asked to retry.
 */
@Injectable()
export class VietQrBanksService {
  private readonly logger = new Logger(VietQrBanksService.name);
  private cache: { banks: VietQrBank[]; expiresAt: number } | null = null;
  private pending: Promise<VietQrBank[]> | null = null;

  list(): Promise<VietQrBank[]> {
    if (this.cache && this.cache.expiresAt > Date.now()) return Promise.resolve(this.cache.banks);
    this.pending ??= this.fetchBanks()
      .then((banks) => {
        this.cache = { banks, expiresAt: Date.now() + CACHE_MS };
        return banks;
      })
      .catch((error: unknown) => {
        this.logger.warn(
          `VietQR bank list unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
        if (this.cache) {
          this.cache.expiresAt = Date.now() + STALE_RETRY_MS;
          return this.cache.banks;
        }
        throw new ServiceUnavailableException(
          'Chưa tải được danh sách ngân hàng VietQR, vui lòng thử lại sau.',
        );
      })
      .finally(() => {
        this.pending = null;
      });
    return this.pending;
  }

  private async fetchBanks(): Promise<VietQrBank[]> {
    const response = await fetch(BANKS_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`VietQR answered ${response.status}`);
    const body = (await response.json()) as { data?: unknown };
    const banks = normalizeVietQrBanks(body.data);
    if (banks.length === 0) throw new Error('VietQR returned no banks');
    return banks;
  }
}
