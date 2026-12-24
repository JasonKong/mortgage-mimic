import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import {
  clientCreateSchema, clientUpdateSchema,
  type AuthUser, type ClientCreateInput, type ClientUpdateInput, taxNumberSchema, type TaxNumberInput } from '@mimic/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { ClientsService } from './clients.service';

@Controller('clients')
export class ClientsController {
  constructor(private readonly clients: ClientsService) {}

  @Post()
  @Roles('ADMIN', 'BROKER')
  create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(clientCreateSchema)) dto: ClientCreateInput) {
    return this.clients.create(user, dto);
  }

  @Get()
  findAll(@CurrentUser() user: AuthUser) {
    return this.clients.findAll(user);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.clients.findOne(user, id);
  }

  @Get(':id/tax-number')
  @Roles('ADMIN', 'BROKER')
  revealTaxNumber(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.clients.revealTaxNumber(user, id);
  }

  @Put(':id/tax-number')
  @Roles('ADMIN', 'BROKER')
  setTaxNumber(
    @CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(taxNumberSchema)) dto: TaxNumberInput,
  ) {
    return this.clients.setTaxNumber(user, id, dto.taxNumber);
  }

  @Patch(':id')
  @Roles('ADMIN', 'BROKER')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(clientUpdateSchema)) dto: ClientUpdateInput,
  ) {
    return this.clients.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @Roles('ADMIN', 'BROKER')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.clients.remove(user, id);
  }
}
