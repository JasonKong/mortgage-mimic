// 开发用种子数据：全部虚构。所有账号的密码见 README（仅限本地开发）。
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Role } from '../src/generated/prisma/client';
import { hashPassword } from '../src/auth/password';

const TENANT = '11111111-1111-4111-8111-111111111111'; // 与迁移里回填旧数据用的 id 一致
const RIVAL = '22222222-2222-4222-8222-222222222222'; // 第二家经纪公司，用来验证隔离
const connect = (tenantId: string) => new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.MIGRATION_DATABASE_URL, options: `-c app.tenant_id=${tenantId}` }),
});
const prisma = connect(TENANT);
const PASSWORD = 'Passw0rd!demo';

async function user(email: string, name: string, role: Role, db = prisma) {
  const passwordHash = await hashPassword(PASSWORD);
  return db.user.upsert({ where: { email }, update: { name, role }, create: { email, name, role, passwordHash } });
}

async function main() {
  // 仅开发环境：给应用角色开启登录（生产环境由运维创建并管理密码）
  await prisma.$executeRawUnsafe(`ALTER ROLE mimic_app LOGIN PASSWORD 'mimic_app'`);
  for (const [id, name] of [[TENANT, 'Mimic Brokerage'], [RIVAL, 'Rival Mortgages']]) {
    await prisma.tenant.upsert({ where: { id }, update: { name }, create: { id, name } });
  }
  const admin = await user('admin@mimic.test', 'Ada Admin', 'ADMIN');
  await prisma.user.update({ where: { id: admin.id }, data: { platformAdmin: true } });
  const broker1 = await user('broker1@mimic.test', 'Brenda Broker', 'BROKER');
  const broker2 = await user('broker2@mimic.test', 'Barry Broker', 'BROKER');
  const sam = await user('sam@mimic.test', 'Sam Client', 'CLIENT');

  const alice = await prisma.client.upsert({
    where: { tenantId_email: { tenantId: TENANT, email: 'alice@example.test' } },
    update: {},
    create: { name: 'Alice Anderson', email: 'alice@example.test', phone: '021 000 0001', brokerId: broker1.id },
  });
  await prisma.client.upsert({
    where: { tenantId_email: { tenantId: TENANT, email: 'sam@mimic.test' } },
    update: { userId: sam.id },
    create: { name: 'Sam Client', email: 'sam@mimic.test', brokerId: broker1.id, userId: sam.id },
  });
  await prisma.client.upsert({
    where: { tenantId_email: { tenantId: TENANT, email: 'bob@example.test' } },
    update: {},
    create: { name: 'Bob Brown', email: 'bob@example.test', phone: '021 000 0002', brokerId: broker2.id },
  });

  // 浏览器测试建的客户：清掉，让种子数据回到固定状态（子数据级联删除）
  await prisma.client.deleteMany({ where: { email: { startsWith: 'e2e-', endsWith: '@example.test' } } });

  // Alice 的档案与一份草稿申请。重复执行 seed 时先清空她名下的子数据再写入，保证幂等。
  const where = { clientId: alice.id };
  await prisma.$transaction([
    prisma.householdMember.deleteMany({ where }),
    prisma.income.deleteMany({ where }),
    prisma.asset.deleteMany({ where }),
    prisma.liability.deleteMany({ where }),
    prisma.application.deleteMany({ where }),
    prisma.note.deleteMany({ where }),
    prisma.task.deleteMany({ where }),
    prisma.integrationRequest.deleteMany({ where }),
    prisma.householdMember.create({ data: { clientId: alice.id, name: 'Adam Anderson', relationship: 'SPOUSE' } }),
    prisma.householdMember.create({
      data: {
        clientId: alice.id, name: 'Amy Anderson', relationship: 'CHILD', isDependant: true,
        dateOfBirth: new Date('2018-05-01'),
      },
    }),
    prisma.income.create({
      data: { clientId: alice.id, type: 'SALARY', description: 'Acme Ltd', amountCents: 9_500_000, frequency: 'ANNUAL' },
    }),
    prisma.asset.create({
      data: { clientId: alice.id, type: 'SAVINGS', description: 'Savings account', valueCents: 6_000_000 },
    }),
    prisma.liability.create({
      data: {
        clientId: alice.id, type: 'CREDIT_CARD', description: 'Visa',
        balanceCents: 250_000, limitCents: 1_000_000, monthlyRepaymentCents: 15_000,
      },
    }),
    prisma.application.create({
      data: { clientId: alice.id, purpose: 'PURCHASE', propertyAddress: '1 Example Street', propertyValueCents: 80_000_000, loanAmountCents: 40_000_000, termYears: 30 },
    }),
  ]);

  // 放款机构与产品目录（演示数据）。准入规则是数据，不是代码。
  const rule = (field: string, op: string, value: unknown, message: string) => ({ field, op, value, message });
  const common = [
    rule('surplusCents', 'gte', 0, '按评估利率计算，月度盈余不足'),
    rule('termYears', 'lte', 30, '最长贷款年限 30 年'),
  ];
  const catalogue = [
    {
      lender: 'Kiwi Bank',
      products: [
        { name: '2 年固定', rateType: 'FIXED', fixedTermYears: 2, repayment: 'PI', rateBps: 599, comparisonRateBps: 641, upfrontFeeCents: 0, annualFeeCents: 0,
          rules: [...common, rule('lvr', 'lte', 80, 'LVR 不能超过 80%'), rule('loanCents', 'gte', 10_000_000, '最低贷款额 $100,000')] },
        { name: '浮动利率', rateType: 'VARIABLE', repayment: 'PI', rateBps: 649, comparisonRateBps: 655, upfrontFeeCents: 0, annualFeeCents: 0,
          rules: [...common, rule('lvr', 'lte', 90, 'LVR 不能超过 90%'), rule('dti', 'lte', 7, 'DTI 不能超过 7 倍')] },
      ],
    },
    {
      lender: 'Harbour Lending',
      products: [
        { name: '5 年固定（低费用）', rateType: 'FIXED', fixedTermYears: 5, repayment: 'PI', rateBps: 629, comparisonRateBps: 633, upfrontFeeCents: 60_000, annualFeeCents: 0,
          rules: [...common, rule('lvr', 'lte', 80, 'LVR 不能超过 80%'), rule('dti', 'lte', 6, 'DTI 不能超过 6 倍'), rule('purpose', 'in', ['PURCHASE', 'REFINANCE'], '用途不支持')] },
        { name: '高端套餐', rateType: 'VARIABLE', repayment: 'PI', rateBps: 569, comparisonRateBps: 611, upfrontFeeCents: 0, annualFeeCents: 39_500,
          rules: [...common, rule('lvr', 'lte', 70, 'LVR 不能超过 70%'), rule('loanCents', 'gte', 50_000_000, '最低贷款额 $500,000')] },
      ],
    },
    {
      lender: 'Regional Credit Union',
      products: [
        { name: '仅付利息（投资）', rateType: 'VARIABLE', repayment: 'IO', rateBps: 689, comparisonRateBps: 694, upfrontFeeCents: 25_000, annualFeeCents: 0,
          rules: [...common, rule('lvr', 'lte', 70, 'LVR 不能超过 70%'), rule('hasSelfEmployedIncome', 'eq', false, '不接受自雇收入')] },
        { name: '首购优惠 1 年固定', rateType: 'FIXED', fixedTermYears: 1, repayment: 'PI', rateBps: 579, comparisonRateBps: 655, upfrontFeeCents: 0, annualFeeCents: 0,
          rules: [...common, rule('lvr', 'lte', 95, 'LVR 不能超过 95%'), rule('purpose', 'eq', 'PURCHASE', '仅限购房')] },
      ],
    },
  ];
  await prisma.product.deleteMany();
  // 佣金规则（演示数值）：一次性 / 尾随 / 经纪人分成，单位基点
  const commission: Record<string, [number, number, number]> = {
    'Kiwi Bank': [65, 15, 7000], 'Harbour Lending': [70, 20, 7000], 'Regional Credit Union': [55, 10, 6000],
  };
  for (const c of catalogue) {
    const lender = await prisma.lender.upsert({ where: { name: c.lender }, update: {}, create: { name: c.lender } });
    const [upfrontBps, trailBps, brokerShareBps] = commission[c.lender];
    const terms = { upfrontBps, trailBps, brokerShareBps };
    await prisma.commissionRule.upsert({ where: { lenderId: lender.id }, update: terms, create: { lenderId: lender.id, ...terms } });
    for (const pr of c.products) {
      await prisma.product.create({ data: { ...pr, lenderId: lender.id, rateType: pr.rateType as 'FIXED' | 'VARIABLE', repayment: pr.repayment as 'PI' | 'IO' } });
    }
  }
  const rival = connect(RIVAL);
  await user('admin@rival.test', 'Rita Rival', 'ADMIN', rival);
  const broker3 = await user('broker@rival.test', 'Rob Rival', 'BROKER', rival);
  await rival.client.upsert({
    where: { tenantId_email: { tenantId: RIVAL, email: 'carol@example.test' } },
    update: {},
    create: { name: 'Carol Rival', email: 'carol@example.test', brokerId: broker3.id },
  });
  await rival.$disconnect();
  console.log('Seeded: admin, 2 brokers, 1 client user, 3 clients, 3 lenders / 6 products.');
}

main().finally(() => prisma.$disconnect());
