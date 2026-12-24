import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { lenderSubmissionSchema, type AuthUser, type LenderSubmissionInput } from '@mimic/shared';
import { CurrentUser, Public, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { IntegrationsService, PROVIDERS, type ProviderName } from './integrations.service';

interface RawRequest { headers: Record<string, string | undefined>; rawBody?: Buffer }

@Controller()
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get('clients/:clientId/integrations') @Roles('ADMIN', 'BROKER')
  forClient(@CurrentUser() u: AuthUser, @Param('clientId', ParseUUIDPipe) id: string) { return this.integrations.listForClient(u, id); }

  @Get('applications/:id/integrations') @Roles('ADMIN', 'BROKER')
  forApplication(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.integrations.listForApplication(u, id); }

  @Post('clients/:clientId/kyc') @Roles('ADMIN', 'BROKER') @HttpCode(202)
  kyc(@CurrentUser() u: AuthUser, @Param('clientId', ParseUUIDPipe) id: string) { return this.integrations.startKyc(u, id); }

  @Post('applications/:id/lender-submission') @Roles('ADMIN', 'BROKER') @HttpCode(202)
  submit(
    @CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(lenderSubmissionSchema)) dto: LenderSubmissionInput,
  ) {
    return this.integrations.submitToLender(u, id, dto.productId);
  }

  @Post('applications/:id/esign') @Roles('ADMIN', 'BROKER') @HttpCode(202)
  esign(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.integrations.sendForSignature(u, id); }

  // 外部系统调用：没有 JWT，身份靠 HMAC 签名
  @Public() @Post('webhooks/:provider') @HttpCode(200)
  webhook(@Param('provider') provider: string, @Req() req: RawRequest) {
    if (!(PROVIDERS as readonly string[]).includes(provider)) throw new NotFoundException();
    return this.integrations.receive(
      provider as ProviderName, { timestamp: req.headers['x-timestamp'], signature: req.headers['x-signature'] }, req.rawBody,
    );
  }
}
