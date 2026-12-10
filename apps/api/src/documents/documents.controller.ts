import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { documentCreateSchema, type AuthUser, type DocumentCreateInput } from '@mimic/shared';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import { DocumentsService } from './documents.service';

// 客户本人也可以上传材料，所以创建/确认不加 @Roles；删除只留给经纪人与管理员。
@Controller()
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get('clients/:clientId/documents')
  list(@CurrentUser() user: AuthUser, @Param('clientId', ParseUUIDPipe) clientId: string) {
    return this.documents.listForClient(user, clientId);
  }

  @Post('clients/:clientId/documents')
  create(
    @CurrentUser() user: AuthUser,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body(new ZodPipe(documentCreateSchema)) dto: DocumentCreateInput,
  ) {
    return this.documents.create(user, clientId, dto);
  }

  @Post('documents/:id/complete')
  @HttpCode(200)
  complete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.documents.complete(user, id);
  }

  @Get('documents/:id/download-url')
  downloadUrl(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.documents.downloadUrl(user, id);
  }

  @Delete('documents/:id')
  @Roles('ADMIN', 'BROKER')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.documents.remove(user, id);
  }
}
