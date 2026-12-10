import type { AuthUser, ProductDto } from '@mimic/shared';
import { ProductsTable } from '@/components/products-table';
import { apiGet } from '@/lib/server-api';

export const dynamic = 'force-dynamic';

export default async function ProductsPage() {
  const [me, products] = await Promise.all([apiGet<AuthUser>('/auth/me'), apiGet<ProductDto[]>('/products')]);
  return (
    <>
      <h1>产品库</h1>
      <p className="muted">准入规则是存在数据库里的数据，由规则引擎解释；管理员可调整利率和上下架（会记入审计）。</p>
      <ProductsTable products={products} isAdmin={me.role === 'ADMIN'} />
    </>
  );
}
