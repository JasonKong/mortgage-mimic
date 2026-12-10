// 阶段 0：前端自己声明类型。阶段 1 起改为从 packages/shared 引用，保证与后端一致。
export type Client = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ClientInput = { name: string; email: string; phone?: string };

// 服务端（容器内）与浏览器访问后端的地址不同：
//   Server Component → http://api:3001（Docker 网络）
//   浏览器          → http://localhost:3001（宿主机映射端口）
export const serverApiUrl = () => process.env.API_URL ?? 'http://localhost:3001';
export const browserApiUrl = () => process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// 把后端的错误响应转成可读文案（class-validator 的 message 可能是数组）
export async function toErrorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return Array.isArray(body.message) ? body.message.join('；') : (body.message ?? res.statusText);
  } catch {
    return res.statusText;
  }
}
