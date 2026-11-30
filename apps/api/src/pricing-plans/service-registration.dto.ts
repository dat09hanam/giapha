import { ServiceRegistrationStatus } from '@prisma/client';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import {
  AMBASSADOR_CODE_MESSAGE,
  AMBASSADOR_CODE_PATTERN,
} from '../ambassadors/ambassador-code.js';

export class CreateServiceRegistrationDto {
  @IsUUID()
  planId!: string;

  /** Who to contact; defaults to the Google name, then the family name. */
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Họ và tên cần ít nhất 2 ký tự.' })
  @MaxLength(100)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Tên dòng họ cần ít nhất 2 ký tự.' })
  @MaxLength(100)
  familyName?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{2}\/\d{2}$/, { message: 'Ngày giỗ họ phải có định dạng DD/MM.' })
  deathAnniversary?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  ancestryOrigin?: string;

  /** A Google ID token from step 2; omitted when the visitor skipped linking Google. */
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  googleCredential?: string;

  @IsOptional()
  @IsEmail({}, { message: 'Email không hợp lệ.' })
  @MaxLength(191)
  email?: string;

  @IsString()
  @Matches(/^0\d{9}$/, { message: 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.' })
  phone!: string;

  @IsOptional()
  @IsString()
  @Matches(AMBASSADOR_CODE_PATTERN, { message: AMBASSADOR_CODE_MESSAGE })
  ambassadorCode?: string;

  /** A paid plan's visitor agrees on the payment step instead (see `consent`). */
  @IsOptional()
  @IsBoolean()
  agreed?: boolean;
}

export class UpdateServiceRegistrationDto {
  @IsOptional()
  @IsEnum(ServiceRegistrationStatus)
  status?: ServiceRegistrationStatus;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  adminNote?: string | null;
}
