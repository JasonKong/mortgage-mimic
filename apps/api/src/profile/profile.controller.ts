import {
  Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post,
} from '@nestjs/common';
import type { AuthUser } from '@mimic/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import { PROFILE_KINDS, ProfileKind, ProfileService } from './profile.service';

function toKind(value: string): ProfileKind {
  if (!(PROFILE_KINDS as string[]).includes(value)) throw new NotFoundException(`Unknown profile section "${value}"`);
  return value as ProfileKind;
}

// /clients/:clientId/profile            → 四类全部
// /clients/:clientId/profile/:kind      → household | incomes | assets | liabilities
@Controller('clients/:clientId/profile')
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get()
  getAll(@CurrentUser() user: AuthUser, @Param('clientId', ParseUUIDPipe) clientId: string) {
    return this.profile.getAll(user, clientId);
  }

  @Get(':kind')
  list(@CurrentUser() user: AuthUser, @Param('clientId', ParseUUIDPipe) clientId: string, @Param('kind') kind: string) {
    return this.profile.list(user, clientId, toKind(kind));
  }

  @Post(':kind')
  @Roles('ADMIN', 'BROKER')
  create(
    @CurrentUser() user: AuthUser,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Param('kind') kind: string,
    @Body() body: unknown,
  ) {
    return this.profile.create(user, clientId, toKind(kind), body);
  }

  @Patch(':kind/:itemId')
  @Roles('ADMIN', 'BROKER')
  update(
    @CurrentUser() user: AuthUser,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Param('kind') kind: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: unknown,
  ) {
    return this.profile.update(user, clientId, toKind(kind), itemId, body);
  }

  @Delete(':kind/:itemId')
  @HttpCode(204)
  @Roles('ADMIN', 'BROKER')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Param('kind') kind: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ) {
    return this.profile.remove(user, clientId, toKind(kind), itemId);
  }
}
