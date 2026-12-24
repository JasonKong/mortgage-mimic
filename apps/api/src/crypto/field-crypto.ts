import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// 字段级加密（AES-256-GCM）。磁盘/备份加密挡不住「能查数据库的人」，应用层加密可以。
// 格式 v1.<iv>.<tag>.<密文>；版本号用于将来轮换密钥。
// context（租户 + 记录 id）参与认证：把 A 的密文复制到 B 的行上，解密会失败。
const VERSION = 'v1';

function key(): Buffer {
  const k = Buffer.from(process.env.FIELD_ENCRYPTION_KEY ?? '', 'base64');
  if (k.length !== 32) throw new Error('FIELD_ENCRYPTION_KEY must be 32 bytes, base64 encoded');
  return k;
}

export function encryptField(plain: string, context: string): string {
  const iv = randomBytes(12); // GCM 的 IV 绝不能重复使用
  const cipher = createCipheriv('aes-256-gcm', key(), iv).setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

export function decryptField(value: string, context: string): string {
  const [version, iv, tag, data] = value.split('.');
  if (version !== VERSION || !iv || !tag || data === undefined) throw new Error('Unknown ciphertext format');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'), { authTagLength: 16 })
    .setAAD(Buffer.from(context))
    .setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}
