import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { productUpdateSchema, type AuthUser, type ProductUpdateInput } from '@mimic/shared';
import { z } from 'zod';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe, parseOrThrow } from '../common/zod.pipe';
import { ProductsService } from './products.service';

const capacityQuery = z.object({
  rateBps: z.coerce.number().int().min(0).max(2000),
  termYears: z.coerce.number().int().min(1).max(40).default(30),
});

@Controller()
@Roles('ADMIN', 'BROKER')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get('products')
  list(@CurrentUser() user: AuthUser) {
    return this.products.list(user);
  }

  // 只有管理员能改利率/上下架；改动会进审计日志
  @Patch('products/:id')
  @Roles('ADMIN')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(productUpdateSchema)) dto: ProductUpdateInput) {
    if (Object.keys(dto).length === 0) throw new BadRequestException('Nothing to update');
    return this.products.update(user, id, dto);
  }

  @Get('applications/:id/product-matches')
  matches(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.products.matchesForApplication(user, id);
  }

  @Get('clients/:clientId/capacity')
  capacity(@CurrentUser() user: AuthUser, @Param('clientId', ParseUUIDPipe) id: string, @Query() q: Record<string, string>) {
    const { rateBps, termYears } = parseOrThrow(capacityQuery, q);
    return this.products.capacity(user, id, rateBps, termYears);
  }
}
