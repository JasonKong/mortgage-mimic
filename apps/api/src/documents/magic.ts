// 文件头（magic bytes）校验：声明的 Content-Type 可以随便写，但文件开头的字节骗不了人。
const SIGNATURES: Record<string, number[]> = {
  'application/pdf': [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  'image/jpeg': [0xff, 0xd8, 0xff],
};

/** 文件开头的字节是否与声明的类型一致；不认识的类型一律返回 false */
export function matchesContentType(head: Uint8Array, contentType: string): boolean {
  const sig = SIGNATURES[contentType];
  if (!sig || head.length < sig.length) return false;
  return sig.every((b, i) => head[i] === b);
}
