-- DropIndex
DROP INDEX "clients_email_key";

-- AlterTable
ALTER TABLE "applications" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "assets" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "audit_events" ADD COLUMN     "tenantId" TEXT DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "taxNumberEnc" TEXT,
ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "commissions" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "household_members" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "incomes" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "integration_requests" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "invitations" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "liabilities" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "notes" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "platformAdmin" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tenantId" TEXT NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111';

-- CreateTable
CREATE TABLE "tenants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "clients_tenantId_email_key" ON "clients"("tenantId", "email");


-- 默认租户，承接迁移前的数据
INSERT INTO "tenants" ("id","name") VALUES ('11111111-1111-4111-8111-111111111111', 'Mimic Brokerage');

ALTER TABLE "applications" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "assets" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "audit_events" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "clients" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "commissions" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "documents" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "household_members" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "incomes" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "integration_requests" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "invitations" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "liabilities" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "notes" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "notifications" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "tasks" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);
ALTER TABLE "users" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id'::text, true);

-- 应用运行时角色：不是表 owner、不是超级用户，受 RLS 约束。登录密码由部署方设置（开发环境在 seed 里）。
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'mimic_app') THEN CREATE ROLE mimic_app NOLOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA public TO mimic_app;

ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "users" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "users" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "users" TO mimic_app;

ALTER TABLE "commissions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "commissions" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "commissions" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "commissions" TO mimic_app;

ALTER TABLE "clients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clients" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "clients" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) AND EXISTS (SELECT 1 FROM "users" p WHERE p."id" = "clients"."brokerId") AND ("clients"."userId" IS NULL OR EXISTS (SELECT 1 FROM "users" p WHERE p."id" = "clients"."userId")));
GRANT SELECT, INSERT, UPDATE, DELETE ON "clients" TO mimic_app;

ALTER TABLE "household_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "household_members" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "household_members" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) AND EXISTS (SELECT 1 FROM "clients" p WHERE p."id" = "household_members"."clientId"));
GRANT SELECT, INSERT, UPDATE, DELETE ON "household_members" TO mimic_app;

ALTER TABLE "incomes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "incomes" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "incomes" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) AND EXISTS (SELECT 1 FROM "clients" p WHERE p."id" = "incomes"."clientId"));
GRANT SELECT, INSERT, UPDATE, DELETE ON "incomes" TO mimic_app;

ALTER TABLE "assets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "assets" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "assets" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) AND EXISTS (SELECT 1 FROM "clients" p WHERE p."id" = "assets"."clientId"));
GRANT SELECT, INSERT, UPDATE, DELETE ON "assets" TO mimic_app;

ALTER TABLE "liabilities" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "liabilities" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "liabilities" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) AND EXISTS (SELECT 1 FROM "clients" p WHERE p."id" = "liabilities"."clientId"));
GRANT SELECT, INSERT, UPDATE, DELETE ON "liabilities" TO mimic_app;

ALTER TABLE "applications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "applications" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "applications" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) AND EXISTS (SELECT 1 FROM "clients" p WHERE p."id" = "applications"."clientId"));
GRANT SELECT, INSERT, UPDATE, DELETE ON "applications" TO mimic_app;

ALTER TABLE "documents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "documents" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "documents" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) AND EXISTS (SELECT 1 FROM "clients" p WHERE p."id" = "documents"."clientId") AND ("documents"."applicationId" IS NULL OR EXISTS (SELECT 1 FROM "applications" p WHERE p."id" = "documents"."applicationId")));
GRANT SELECT, INSERT, UPDATE, DELETE ON "documents" TO mimic_app;

ALTER TABLE "notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notes" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "notes" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) AND EXISTS (SELECT 1 FROM "clients" p WHERE p."id" = "notes"."clientId") AND ("notes"."applicationId" IS NULL OR EXISTS (SELECT 1 FROM "applications" p WHERE p."id" = "notes"."applicationId")) AND EXISTS (SELECT 1 FROM "users" p WHERE p."id" = "notes"."authorId"));
GRANT SELECT, INSERT, UPDATE, DELETE ON "notes" TO mimic_app;

ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tasks" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "tasks" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) AND EXISTS (SELECT 1 FROM "clients" p WHERE p."id" = "tasks"."clientId") AND ("tasks"."applicationId" IS NULL OR EXISTS (SELECT 1 FROM "applications" p WHERE p."id" = "tasks"."applicationId")) AND EXISTS (SELECT 1 FROM "users" p WHERE p."id" = "tasks"."assigneeId"));
GRANT SELECT, INSERT, UPDATE, DELETE ON "tasks" TO mimic_app;

ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notifications" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "notifications" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) AND EXISTS (SELECT 1 FROM "users" p WHERE p."id" = "notifications"."userId"));
GRANT SELECT, INSERT, UPDATE, DELETE ON "notifications" TO mimic_app;

ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invitations" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "invitations" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) AND EXISTS (SELECT 1 FROM "clients" p WHERE p."id" = "invitations"."clientId"));
GRANT SELECT, INSERT, UPDATE, DELETE ON "invitations" TO mimic_app;

ALTER TABLE "integration_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "integration_requests" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "integration_requests" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) AND EXISTS (SELECT 1 FROM "clients" p WHERE p."id" = "integration_requests"."clientId") AND ("integration_requests"."applicationId" IS NULL OR EXISTS (SELECT 1 FROM "applications" p WHERE p."id" = "integration_requests"."applicationId")));
GRANT SELECT, INSERT, UPDATE, DELETE ON "integration_requests" TO mimic_app;

ALTER TABLE "audit_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_events" FORCE ROW LEVEL SECURITY;
-- 没有租户上下文时只能写「无主」记录（如未知邮箱登录失败），且任何租户都读不到它
CREATE POLICY tenant_isolation ON "audit_events" TO mimic_app
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" IS NOT DISTINCT FROM NULLIF(current_setting('app.tenant_id', true), ''));
GRANT SELECT, INSERT ON "audit_events" TO mimic_app;

ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenants" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "tenants" TO mimic_app
  USING ("id" = current_setting('app.tenant_id', true))
  WITH CHECK ("id" = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT ON "tenants" TO mimic_app;

-- 全平台共享的目录与系统表
GRANT SELECT ON "lenders", "commission_rules" TO mimic_app;
GRANT SELECT, UPDATE ON "products" TO mimic_app;
GRANT SELECT, INSERT, DELETE ON "webhook_events" TO mimic_app;

-- 跨租户的窄口查询：以 owner 身份执行，只返回租户 id
CREATE FUNCTION tenant_of_user_email(text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT "tenantId" FROM users WHERE email = $1 $$;
REVOKE ALL ON FUNCTION tenant_of_user_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tenant_of_user_email(text) TO mimic_app;
CREATE FUNCTION tenant_of_invitation(text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT "tenantId" FROM invitations WHERE "tokenHash" = $1 $$;
REVOKE ALL ON FUNCTION tenant_of_invitation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tenant_of_invitation(text) TO mimic_app;
CREATE FUNCTION tenant_of_integration_request(text) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT "tenantId" FROM integration_requests WHERE id = $1 $$;
REVOKE ALL ON FUNCTION tenant_of_integration_request(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tenant_of_integration_request(text) TO mimic_app;
CREATE FUNCTION all_tenant_ids() RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT id FROM tenants $$;
REVOKE ALL ON FUNCTION all_tenant_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION all_tenant_ids() TO mimic_app;
