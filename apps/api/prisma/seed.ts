// 开发用种子数据：全部虚构。所有账号的密码见 README（仅限本地开发）。
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Role } from '../src/generated/prisma/client';
import { hashPassword } from '../src/auth/password';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const PASSWORD = 'Passw0rd!demo';

async function user(email: string, name: string, role: Role) {
  const passwordHash = await hashPassword(PASSWORD);
  return prisma.user.upsert({ where: { email }, update: { name, role }, create: { email, name, role, passwordHash } });
}

async function main() {
  await user('admin@mimic.test', 'Ada Admin', 'ADMIN');
  const broker1 = await user('broker1@mimic.test', 'Brenda Broker', 'BROKER');
  const broker2 = await user('broker2@mimic.test', 'Barry Broker', 'BROKER');
  const sam = await user('sam@mimic.test', 'Sam Client', 'CLIENT');

  const alice = await prisma.client.upsert({
    where: { email: 'alice@example.test' },
    update: {},
    create: { name: 'Alice Anderson', email: 'alice@example.test', phone: '021 000 0001', brokerId: broker1.id },
  });
  await prisma.client.upsert({
    where: { email: 'sam@mimic.test' },
    update: { userId: sam.id },
    create: { name: 'Sam Client', email: 'sam@mimic.test', brokerId: broker1.id, userId: sam.id },
  });
  await prisma.client.upsert({
    where: { email: 'bob@example.test' },
    update: {},
    create: { name: 'Bob Brown', email: 'bob@example.test', phone: '021 000 0002', brokerId: broker2.id },
  });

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
      data: { clientId: alice.id, purpose: 'PURCHASE', propertyAddress: '1 Example Street', propertyValueCents: 80_000_000 },
    }),
  ]);
  console.log('Seeded: admin, 2 brokers, 1 client user, 3 clients.');
}

main().finally(() => prisma.$disconnect());
