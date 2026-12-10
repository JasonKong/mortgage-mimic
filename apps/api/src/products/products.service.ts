import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  assessServiceability, assessableAnnualIncomeCents, assessableMonthlyIncomeCents, dti as dtiRatio, evaluateRules,
  interestOverMonthsCents, lvrPct, maxLoanCents, monthlyPaymentCents, totalInterestCents,
  type IncomeItem, type LiabilityItem, type Scenario,
} from '@mimic/calc';
import {
  rulesSchema, type AuthUser, type MatchScenarioDto, type ProductDto, type ProductMatchDto, type ProductMatchesDto,
  type ProductUpdateInput,
} from '@mimic/shared';
import { AuditService } from '../audit/audit.service';
import { clientScope } from '../common/access';
import { ClientsService } from '../clients/clients.service';
import { PrismaService } from '../prisma/prisma.service';

type ProductRow = Awaited<ReturnType<ProductsService['loadProducts']>>[number];

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: ClientsService,
    private readonly audit: AuditService,
  ) {}

  private loadProducts(includeInactive: boolean) {
    return this.prisma.product.findMany({
      where: includeInactive ? {} : { active: true },
      include: { lender: { select: { name: true } } },
      orderBy: [{ lender: { name: 'asc' } }, { rateBps: 'asc' }],
    });
  }

  private dto(p: ProductRow): ProductDto {
    const parsed = rulesSchema.safeParse(p.rules);
    return {
      id: p.id, lenderId: p.lenderId, lenderName: p.lender.name, name: p.name, rateType: p.rateType,
      fixedTermYears: p.fixedTermYears, repayment: p.repayment, rateBps: p.rateBps, comparisonRateBps: p.comparisonRateBps,
      upfrontFeeCents: p.upfrontFeeCents, annualFeeCents: p.annualFeeCents, active: p.active,
      rules: parsed.success ? parsed.data : [], // 规则无效时不展示；匹配时会按「不合格」处理
    };
  }

  /** 管理员能看到下架的产品，经纪人只看在售的 */
  async list(user: AuthUser) {
    return (await this.loadProducts(user.role === 'ADMIN')).map((p) => this.dto(p));
  }

  async update(user: AuthUser, id: string, dto: ProductUpdateInput) {
    const before = await this.prisma.product.findUnique({ where: { id } });
    if (!before) throw new NotFoundException(`Product ${id} not found`);
    await this.audit.run(async (tx, log) => {
      const after = await tx.product.update({ where: { id }, data: dto });
      await log({
        actorId: user.id, action: 'product.update', entityType: 'Product', entityId: id,
        before: { rateBps: before.rateBps, comparisonRateBps: before.comparisonRateBps, active: before.active },
        after: { rateBps: after.rateBps, comparisonRateBps: after.comparisonRateBps, active: after.active },
      });
    });
    return this.dto((await this.loadProducts(true)).find((p) => p.id === id)!);
  }

  /** 客户档案 → 计算引擎的输入。收入、负债、家庭人数都来自已保存的档案。 */
  private async financials(clientId: string) {
    const [incomes, liabilities, household] = await Promise.all([
      this.prisma.income.findMany({ where: { clientId } }),
      this.prisma.liability.findMany({ where: { clientId } }),
      this.prisma.householdMember.findMany({ where: { clientId } }),
    ]);
    const incomeItems: IncomeItem[] = incomes.map((i) => ({ type: i.type, amountCents: i.amountCents, frequency: i.frequency }));
    const liabilityItems: LiabilityItem[] = liabilities.map((l) => ({
      type: l.type, balanceCents: l.balanceCents, limitCents: l.limitCents, monthlyRepaymentCents: l.monthlyRepaymentCents,
    }));
    const dependants = household.filter((m) => m.isDependant).length;
    const adults = 1 + household.length - dependants; // 申请人 + 非被抚养的家庭成员（如配偶）
    return { incomeItems, liabilityItems, adults, dependants, totalDebtCents: liabilities.reduce((s, l) => s + l.balanceCents, 0) };
  }

  async matchesForApplication(user: AuthUser, applicationId: string): Promise<ProductMatchesDto> {
    const app = await this.prisma.application.findFirst({ where: { id: applicationId, client: clientScope(user) } });
    if (!app) throw new NotFoundException(`Application ${applicationId} not found`);
    const { loanAmountCents: loan, propertyValueCents: value, termYears: term, purpose } = app;
    if (loan == null || value == null || term == null || !purpose || value === 0) {
      throw new UnprocessableEntityException('The application needs a purpose, property value, loan amount and term before products can be matched');
    }
    const f = await this.financials(app.clientId);
    const annualIncome = assessableAnnualIncomeCents(f.incomeItems);
    const hasSelfEmployedIncome = f.incomeItems.some((i) => i.type === 'SELF_EMPLOYED');
    const lvr = lvrPct(loan, value);
    // 没有可计入收入时 DTI 没有意义：不放进场景，依赖 DTI 的规则会按「缺少数据」失败（fail closed）
    const dti = annualIncome > 0 ? dtiRatio(f.totalDebtCents + loan, annualIncome) : undefined;

    const scenario: MatchScenarioDto = {
      loanCents: loan, propertyValueCents: value, termYears: term, purpose, lvr, dti: dti ?? -1,
      incomeMonthlyCents: assessableMonthlyIncomeCents(f.incomeItems), adults: f.adults, dependants: f.dependants,
      hasSelfEmployedIncome,
    };

    const products = await this.loadProducts(false);
    const matches: ProductMatchDto[] = products.map((p) => {
      const loanInput = { principalCents: loan, annualRateBps: p.rateBps, termYears: term, repayment: p.repayment };
      const a = assessServiceability({
        incomes: f.incomeItems, liabilities: f.liabilityItems, adults: f.adults, dependants: f.dependants, loan: loanInput,
      });
      const parsed = rulesSchema.safeParse(p.rules);
      const scene: Scenario = {
        lvr, loanCents: loan, propertyValueCents: value, termYears: term, purpose, hasSelfEmployedIncome,
        surplusCents: a.surplusCents, dti,
      };
      const result = parsed.success
        ? evaluateRules(scene, parsed.data)
        : { eligible: false, failures: [{ field: 'rules', message: '产品规则配置无效，已按不合格处理' }] };
      const months5 = Math.min(60, term * 12);
      return {
        product: this.dto(p),
        eligible: result.eligible,
        failures: result.failures,
        monthlyRepaymentCents: monthlyPaymentCents(loanInput),
        totalInterestCents: totalInterestCents(loanInput),
        fiveYearCostCents: interestOverMonthsCents(loanInput, months5) + p.upfrontFeeCents + p.annualFeeCents * Math.min(5, term),
        surplusCents: a.surplusCents,
      };
    });
    // 合格的在前；同组内按「前 5 年成本」从低到高
    matches.sort((x, y) => Number(y.eligible) - Number(x.eligible) || x.fiveYearCostCents - y.fiveYearCostCents);
    return { scenario, matches };
  }

  /** 按当前档案估算该客户在给定利率下的最大可贷额 */
  async capacity(user: AuthUser, clientId: string, rateBps: number, termYears: number) {
    await this.clients.getAccessible(user, clientId);
    const f = await this.financials(clientId);
    const base = { incomes: f.incomeItems, liabilities: f.liabilityItems, adults: f.adults, dependants: f.dependants };
    const maxLoan = maxLoanCents({ ...base, loan: { annualRateBps: rateBps, termYears, repayment: 'PI' } });
    const check = assessServiceability({ ...base, loan: { principalCents: maxLoan, annualRateBps: rateBps, termYears, repayment: 'PI' } });
    return {
      maxLoanCents: maxLoan, assessmentRateBps: check.assessmentRateBps, incomeMonthlyCents: check.incomeMonthlyCents,
      commitmentsMonthlyCents: check.commitmentsMonthlyCents, livingExpensesMonthlyCents: check.livingExpensesMonthlyCents,
    };
  }
}
