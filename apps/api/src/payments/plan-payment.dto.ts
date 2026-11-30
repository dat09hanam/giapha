import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

const trimmed = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
const trimmedOrUndefined = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() || undefined : value;

/** The clan head starts a transfer: no plan (or the family's own) renews, another plan buys it. */
export class CreatePlanPaymentDto {
  @IsOptional()
  @IsUUID()
  planId?: string;
}

export class ConfirmPlanPaymentDto {
  /** The bank's transaction id from the statement; unique, so one transfer never pays twice. */
  @IsOptional()
  @Transform(trimmedOrUndefined)
  @IsString()
  @Matches(/^[A-Za-z0-9._/-]{4,100}$/, {
    message: 'Mã giao dịch ngân hàng chỉ gồm chữ, số và . _ / - (4–100 ký tự).',
  })
  bankReference?: string;

  @IsOptional()
  @Transform(trimmedOrUndefined)
  @IsString()
  @MaxLength(255)
  note?: string;
}

export class RejectPlanPaymentDto {
  @IsOptional()
  @Transform(trimmedOrUndefined)
  @IsString()
  @MaxLength(255)
  note?: string;
}

export class UpdatePaymentAccountDto {
  /**
   * The bank as VietQR names it: the picker sends the short name (e.g. Vietcombank, MBBank, BIDV;
   * a few contain a space, e.g. "BNP HN"). A VietQR code or BIN (VCB, 970422) is accepted too.
   */
  @Transform(trimmed)
  @IsString()
  @Matches(/^(?=.{2,20}$)[A-Za-z0-9]+(?: [A-Za-z0-9]+)*$/, {
    message: 'Hãy chọn ngân hàng trong danh sách.',
  })
  bank!: string;

  /** Letters are allowed so a virtual account (VA) number created in SePay can be used. */
  @Transform(trimmed)
  @IsString()
  @Matches(/^[A-Za-z0-9]{4,30}$/, { message: 'Số tài khoản gồm 4–30 chữ hoặc số, không dấu cách.' })
  accountNumber!: string;

  @Transform(trimmed)
  @IsString()
  @MinLength(2, { message: 'Tên chủ tài khoản cần ít nhất 2 ký tự.' })
  @MaxLength(100)
  accountName!: string;

  @IsString()
  @MinLength(1, { message: 'Hãy nhập mật khẩu hiện tại để xác nhận.' })
  @MaxLength(200)
  currentPassword!: string;
}
