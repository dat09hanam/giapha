import {
  IsBoolean,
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
} from '../../ambassadors/ambassador-code.js';
import { GoogleCredentialDto } from '../../auth/dto/google-credential.dto.js';

export class GoogleSignupDto extends GoogleCredentialDto {
  /** The free plan chosen in the price list; without it, the plan marked for Google sign-up. */
  @IsOptional()
  @IsUUID()
  planId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsString()
  @Matches(/^\d{2}\/\d{2}$/, { message: 'Ngày giỗ họ phải có định dạng DD/MM.' })
  deathAnniversary!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  ancestryOrigin?: string;

  @IsString()
  @Matches(/^0\d{9}$/, { message: 'Số điện thoại Trưởng họ gồm 10 chữ số, bắt đầu bằng 0.' })
  headPhone!: string;

  @IsBoolean()
  agreed!: boolean;

  @IsOptional()
  @IsString()
  @Matches(AMBASSADOR_CODE_PATTERN, { message: AMBASSADOR_CODE_MESSAGE })
  ambassadorCode?: string;
}
