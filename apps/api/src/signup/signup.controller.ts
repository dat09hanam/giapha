import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { FastifyReply } from 'fastify';

import type { AuthProfile } from '../auth/auth.service.js';
import { GoogleIdTokenVerifier } from '../auth/google-id-token.js';
import { replyWithSession } from '../auth/session-reply.js';
import { AuthThrottleGuard } from '../common/auth/auth-throttle.guard.js';
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { GoogleCredentialDto } from '../auth/dto/google-credential.dto.js';
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { GoogleSignupDto } from './dto/google-signup.dto.js';
import { SignupService } from './signup.service.js';

export type GoogleSignupResponse = {
  profile: AuthProfile;
  member: { username: string; password: string };
};

@Controller('auth/google')
export class SignupController {
  constructor(
    @Inject(SignupService) private readonly signup: SignupService,
    @Inject(GoogleIdTokenVerifier) private readonly google: GoogleIdTokenVerifier,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  /**
   * Whether this Google account may still become a new family's clan head, asked as soon as the
   * sign-up form links it. It answers only for an account the caller proved they hold.
   */
  @Post('check')
  @UseGuards(AuthThrottleGuard)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async check(@Body() input: GoogleCredentialDto): Promise<{ available: boolean; email: string }> {
    const identity = await this.google.verify(input.credential);
    return { available: await this.signup.isGoogleAvailable(identity), email: identity.email };
  }

  @Post('register')
  @UseGuards(AuthThrottleGuard)
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  async register(
    @Body() input: GoogleSignupDto,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<GoogleSignupResponse> {
    const identity = await this.google.verify(input.credential);
    const result = await this.signup.registerWithGoogle(identity, input);
    return { profile: replyWithSession(reply, result, this.config), member: result.member };
  }
}
