import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { JOBS, type AuthUser, type DocumentCreateInput, type ProcessDocumentJob } from '@mimic/shared';
import { AuditService } from '../audit/audit.service';
import { clientScope } from '../common/access';
import { ClientsService } from '../clients/clients.service';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

// 对象 key 里不放用户原始文件名里的特殊字符（路径穿越、控制字符等）；原文件名只存数据库，下载时再带上
const safeName = (name: string) => name.replace(/[^A-Za-z0-9._-]/g, '_').slice(-100);

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: ClientsService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly jobs: JobsService,
  ) {}

  private async getAccessible(user: AuthUser, id: string) {
    const doc = await this.prisma.document.findFirst({ where: { id, client: clientScope(user) } });
    if (!doc) throw new NotFoundException(`Document ${id} not found`);
    return doc;
  }

  async listForClient(user: AuthUser, clientId: string) {
    await this.clients.getAccessible(user, clientId);
    return this.prisma.document.findMany({ where: { clientId }, orderBy: { createdAt: 'desc' } });
  }

  /**
   * 第 1 步：登记元数据并签发上传 URL。此时文件还没传，记录是 PENDING_UPLOAD。
   * 文件本体由浏览器直传对象存储，不经过 api。
   */
  async create(user: AuthUser, clientId: string, dto: DocumentCreateInput) {
    await this.clients.getAccessible(user, clientId);
    if (dto.applicationId) {
      const app = await this.prisma.application.findFirst({ where: { id: dto.applicationId, clientId } });
      if (!app) throw new BadRequestException('applicationId does not belong to this client');
    }
    const storageKey = `clients/${clientId}/${randomUUID()}-${safeName(dto.filename)}`;
    const document = await this.audit.run(async (tx, log) => {
      const doc = await tx.document.create({ data: { ...dto, clientId, storageKey, uploadedById: user.id } });
      await log({
        actorId: user.id, action: 'document.create', entityType: 'Document',
        entityId: doc.id, clientId, after: doc,
      });
      return doc;
    });
    const url = await this.storage.presignUpload(storageKey, dto.contentType, dto.sizeBytes);
    return { document, upload: { url, method: 'PUT' as const, headers: { 'Content-Type': dto.contentType } } };
  }

  /**
   * 第 2 步：上传完成后确认。服务端向对象存储核对「文件真的在、大小和类型与登记一致」，
   * 才把状态改成 UPLOADED。不一致就删掉对象和记录 —— 不信任客户端声明。
   * 确认成功后再交给后台任务做内容校验（文件头）和指纹计算。
   */
  async complete(user: AuthUser, id: string) {
    const doc = await this.getAccessible(user, id);
    if (doc.status === 'UPLOADED') return doc;
    const head = await this.storage.head(doc.storageKey);
    if (!head) throw new UnprocessableEntityException('File has not been uploaded yet');
    const typeOk = !head.contentType || head.contentType.split(';')[0] === doc.contentType;
    if (head.sizeBytes !== doc.sizeBytes || !typeOk) {
      await this.storage.delete(doc.storageKey);
      await this.audit.run(async (tx, log) => {
        await tx.document.delete({ where: { id } });
        await log({
          actorId: user.id, action: 'document.reject', entityType: 'Document', entityId: id, clientId: doc.clientId,
          before: doc, meta: { reason: 'size_or_type_mismatch', actualSize: head.sizeBytes, actualType: head.contentType },
        });
      });
      throw new UnprocessableEntityException('Uploaded file does not match the declared size or type; it was discarded');
    }
    const updated = await this.audit.run(async (tx, log) => {
      const after = await tx.document.update({ where: { id }, data: { status: 'UPLOADED' } });
      await log({
        actorId: user.id, action: 'document.complete', entityType: 'Document', entityId: id, clientId: doc.clientId,
        before: { status: doc.status }, after: { status: after.status },
      });
      return after;
    });
    const job: ProcessDocumentJob = { documentId: id };
    await this.jobs.enqueue(JOBS.processDocument, job);
    return updated;
  }

  async downloadUrl(user: AuthUser, id: string) {
    const doc = await this.getAccessible(user, id);
    if (doc.status !== 'UPLOADED') throw new NotFoundException('File is not available yet');
    return { url: await this.storage.presignDownload(doc.storageKey, doc.filename) };
  }

  async remove(user: AuthUser, id: string) {
    const doc = await this.getAccessible(user, id);
    await this.storage.delete(doc.storageKey);
    await this.audit.run(async (tx, log) => {
      await tx.document.delete({ where: { id } });
      await log({
        actorId: user.id, action: 'document.delete', entityType: 'Document',
        entityId: id, clientId: doc.clientId, before: doc,
      });
    });
  }
}
