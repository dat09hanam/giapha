import type { Prisma } from '@prisma/client';

import { bytesToNumber, managerAccountWhere } from './family-plan.js';
import { BYTES_PER_MEGABYTE } from './family-storage.js';
import { formatMegabytes, type PlanRights } from './plan-rights.js';

/** What a family holds today, measured against a plan's limits. Storage is in megabytes. */
export type FamilyUsage = { members: number; managers: number; storageMb: number };

/** Megabytes a stored byte count takes, rounded up. */
export function megabytesUsed(bytes: bigint): number {
  return Math.ceil(bytesToNumber(bytes) / BYTES_PER_MEGABYTE);
}

export async function readFamilyUsage(
  db: Pick<Prisma.TransactionClient, 'family' | 'person' | 'user'>,
  familyId: string,
): Promise<FamilyUsage> {
  const [family, members, managers] = await Promise.all([
    db.family.findUnique({ where: { id: familyId }, select: { storageUsedBytes: true } }),
    db.person.count({ where: { familyId } }),
    db.user.count({ where: managerAccountWhere(familyId) }),
  ]);
  return { members, managers, storageMb: megabytesUsed(family?.storageUsedBytes ?? 0n) };
}

/** Each way the family's current data is over a plan's limits, worded for the clan head. */
export function limitsExceeded(usage: FamilyUsage, rights: PlanRights): string[] {
  const over: string[] = [];
  if (rights.maxMembers !== null && usage.members > rights.maxMembers) {
    over.push(`${usage.members} thành viên trên cây (gói cho tối đa ${rights.maxMembers})`);
  }
  if (rights.maxManagers !== null && usage.managers > rights.maxManagers) {
    over.push(`${usage.managers} tài khoản quản trị chi (gói cho tối đa ${rights.maxManagers})`);
  }
  if (rights.maxStorageMb !== null && usage.storageMb > rights.maxStorageMb) {
    over.push(
      `${formatMegabytes(usage.storageMb)} lưu trữ (gói cho tối đa ${formatMegabytes(rights.maxStorageMb)})`,
    );
  }
  return over;
}

/** The refusal shown when the family's data does not fit the plan it chose. */
export function planTooSmallMessage(over: readonly string[], planName: string): string {
  return `Dòng họ đang có ${over.join(', ')}, vượt giới hạn của gói “${planName}”. Hãy chọn gói lớn hơn hoặc giảm bớt trước khi đổi.`;
}
