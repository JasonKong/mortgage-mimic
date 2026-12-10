import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable } from '@nestjs/common';

const env = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is required`);
  return v;
};

// 两个客户端、同一个桶：
//   internal —— api 容器访问对象存储（http://s3:9090），用来 HEAD/DELETE
//   public   —— 只用来「计算预签名 URL」，host 写成浏览器能访问的地址（http://localhost:9090）。
// 预签名 URL 的 host 是签名的一部分，所以不能先用内部地址签、再替换成外部地址。签名是纯本地计算，不会发起网络请求。
@Injectable()
export class StorageService {
  private readonly bucket = env('S3_BUCKET');
  private readonly credentials = { accessKeyId: env('S3_ACCESS_KEY'), secretAccessKey: env('S3_SECRET_KEY') };
  private readonly internal = this.client(env('S3_ENDPOINT'));
  private readonly external = this.client(env('S3_PUBLIC_ENDPOINT'));

  private client(endpoint: string) {
    return new S3Client({ endpoint, region: 'us-east-1', credentials: this.credentials, forcePathStyle: true });
  }

  /** 预签名上传 URL：浏览器直接 PUT 到对象存储，文件不经过 api。5 分钟有效。 */
  presignUpload(key: string, contentType: string, sizeBytes: number) {
    return getSignedUrl(
      this.external,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType, ContentLength: sizeBytes }),
      { expiresIn: 300, signableHeaders: new Set(['content-type', 'content-length']) },
    );
  }

  /** 预签名下载 URL，强制以附件方式下载并带原文件名 */
  presignDownload(key: string, filename: string) {
    return getSignedUrl(
      this.external,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      }),
      { expiresIn: 300 },
    );
  }

  /** 查对象是否存在及其实际大小/类型；不存在返回 null */
  async head(key: string): Promise<{ sizeBytes: number; contentType?: string } | null> {
    try {
      const r = await this.internal.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { sizeBytes: r.ContentLength ?? 0, contentType: r.ContentType };
    } catch (e) {
      const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404) return null;
      throw e;
    }
  }

  /** 流式读取对象：计算 sha256，并保留文件开头 16 字节用于类型校验（不把整个文件读进内存） */
  async digest(key: string): Promise<{ sha256: string; head: Buffer }> {
    const r = await this.internal.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    const hash = createHash('sha256');
    let head = Buffer.alloc(0);
    for await (const chunk of r.Body as AsyncIterable<Buffer>) {
      hash.update(chunk);
      if (head.length < 16) head = Buffer.concat([head, chunk]).subarray(0, 16);
    }
    return { sha256: hash.digest('hex'), head };
  }

  async delete(key: string): Promise<void> {
    await this.internal.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
