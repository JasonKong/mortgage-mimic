#!/usr/bin/env bash
# 端到端冒烟测试：对运行中的 API 断言认证、角色、数据隔离与各模块行为。
# 前置：make up && make seed。用法：./scripts/smoke.sh   （API 地址可用 API=... 覆盖）
set -u
API="${API:-http://localhost:3001}"
PASS="Passw0rd!demo"
fails=0; total=0

json() { python3 -c "import sys,json; d=json.load(sys.stdin); print(eval(sys.argv[1], {'d': d}))" "$1"; }

# call METHOD PATH TOKEN [BODY] → 设置 STATUS 与 BODY_OUT
call() {
  local method="$1" path="$2" token="$3" body="${4:-}"
  local args=(-s -o /tmp/smoke_body -w '%{http_code}' -X "$method" "$API$path")
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  [ -n "$body" ] && args+=(-H 'content-type: application/json' -d "$body")
  STATUS=$(curl "${args[@]}"); BODY_OUT=$(cat /tmp/smoke_body)
}

# expect "说明" 期望状态码
expect() {
  total=$((total+1))
  if [ "$STATUS" = "$2" ]; then echo "  ok   $1 ($STATUS)"; else
    echo "  FAIL $1: expected $2, got $STATUS — $BODY_OUT"; fails=$((fails+1)); fi
}

# expect_eq "说明" 实际 期望
expect_eq() {
  total=$((total+1))
  if [ "$2" = "$3" ]; then echo "  ok   $1 ($2)"; else echo "  FAIL $1: expected '$3', got '$2'"; fails=$((fails+1)); fi
}

login() { call POST /auth/login "" "{\"email\":\"$1\",\"password\":\"$PASS\"}"; echo "$BODY_OUT" | json "d['accessToken']"; }

echo "# 认证"
call GET /clients "" ; expect "无 token 访问被拒" 401
call POST /auth/login "" '{"email":"admin@mimic.test","password":"wrong-password"}'; expect "错误密码 401" 401
call POST /auth/login "" '{"email":"nobody@mimic.test","password":"whatever12"}'; expect "不存在的账号 401" 401
call GET /clients "garbage.token.here"; expect "伪造 token 401" 401
ADMIN=$(login admin@mimic.test); B1=$(login broker1@mimic.test); B2=$(login broker2@mimic.test); SAM=$(login sam@mimic.test)
call GET /auth/me "$B1"; expect "me 返回当前用户" 200
expect_eq "me.role" "$(echo "$BODY_OUT" | json "d['role']")" BROKER
call POST /auth/register "" '{"name":"X","email":"not-an-email","password":"short"}'; expect "注册参数非法 400" 400

echo "# 客户数据隔离"
call GET /clients "$B1"; N1=$(echo "$BODY_OUT" | json "len(d)"); expect "broker1 列表" 200
call GET /clients "$B2"; N2=$(echo "$BODY_OUT" | json "len(d)")
call GET /clients "$ADMIN"; NA=$(echo "$BODY_OUT" | json "len(d)")
call GET /clients "$SAM"; NS=$(echo "$BODY_OUT" | json "len(d)")
expect_eq "broker1 看到 2 个客户" "$N1" 2
expect_eq "broker2 看到 1 个客户" "$N2" 1
expect_eq "admin 看到全部 3 个" "$NA" 3
expect_eq "client 只看到自己 1 个" "$NS" 1
call GET /clients "$B1"; ALICE=$(echo "$BODY_OUT" | json "[c['id'] for c in d if c['name']=='Alice Anderson'][0]")
call GET /clients "$B2"; BOB=$(echo "$BODY_OUT" | json "d[0]['id']")
call GET "/clients/$ALICE" "$B2"; expect "broker2 读 broker1 的客户 → 404" 404
call PATCH "/clients/$ALICE" "$B2" '{"name":"hacked"}'; expect "broker2 改 broker1 的客户 → 404" 404
call DELETE "/clients/$ALICE" "$B2"; expect "broker2 删 broker1 的客户 → 404" 404
call GET "/clients/$BOB" "$B1"; expect "broker1 读 broker2 的客户 → 404" 404
call GET "/clients/$ALICE" "$ADMIN"; expect "admin 可读任何客户" 200

echo "# 角色限制"
call POST /clients "$SAM" '{"name":"Nope","email":"nope@example.test"}'; expect "client 不能新建客户 → 403" 403
call PATCH "/clients/$ALICE" "$SAM" '{"name":"x"}'; expect "client 不能改客户 → 403" 403

echo "# 客户 CRUD（经纪人）"
call GET /auth/me "$B1"; B1ID=$(echo "$BODY_OUT" | json "d['id']")
call POST /clients "$B1" '{"name":"Smoke Test","email":"smoke@example.test","brokerId":"00000000-0000-4000-8000-000000000000"}'
expect "新建客户" 201; SMOKE=$(echo "$BODY_OUT" | json "d['id']")
expect_eq "经纪人传 brokerId 被忽略，归属自己" "$(echo "$BODY_OUT" | json "d['brokerId']")" "$B1ID"
call POST /clients "$B1" '{"name":"Dup","email":"smoke@example.test"}'; expect "邮箱重复 409" 409
call POST /clients "$B1" '{"name":"","email":"bad"}'; expect "参数非法 400" 400
call PATCH "/clients/$SMOKE" "$B1" '{"phone":"022 999 999"}'; expect "更新" 200
call DELETE "/clients/$SMOKE" "$B1"; expect "删除" 204
call GET "/clients/$SMOKE" "$B1"; expect "删除后 404" 404

echo "# 客户档案"
call GET "/clients/$ALICE/profile" "$B1"; expect "读取完整档案" 200
expect_eq "household 条数" "$(echo "$BODY_OUT" | json "len(d['household'])")" 2
expect_eq "incomes 条数" "$(echo "$BODY_OUT" | json "len(d['incomes'])")" 1
call GET "/clients/$ALICE/profile" "$B2"; expect "其他经纪人读档案 → 404" 404
call GET "/clients/$ALICE/profile" "$SAM"; expect "其他客户读档案 → 404" 404
call GET /clients "$SAM"; SAMC=$(echo "$BODY_OUT" | json "d[0]['id']")
call GET "/clients/$SAMC/profile" "$SAM"; expect "客户读自己的档案" 200
call GET "/clients/$ALICE/profile/nonsense" "$B1"; expect "未知档案类型 404" 404
call POST "/clients/$ALICE/profile/incomes" "$B1" '{"type":"RENTAL","description":"Flat","amountCents":120000,"frequency":"MONTHLY"}'
expect "新增收入" 201; INC=$(echo "$BODY_OUT" | json "d['id']")
call POST "/clients/$ALICE/profile/incomes" "$B1" '{"type":"RENTAL","description":"Flat","amountCents":1.5,"frequency":"MONTHLY"}'; expect "金额非整数 400" 400
call POST "/clients/$ALICE/profile/incomes" "$B1" '{"type":"LOTTERY","description":"x","amountCents":1,"frequency":"MONTHLY"}'; expect "枚举非法 400" 400
call POST "/clients/$ALICE/profile/incomes" "$SAM" '{"type":"RENTAL","description":"x","amountCents":1,"frequency":"MONTHLY"}'; expect "客户不能写档案 403" 403
call POST "/clients/$ALICE/profile/incomes" "$B2" '{"type":"RENTAL","description":"x","amountCents":1,"frequency":"MONTHLY"}'; expect "其他经纪人写档案 404" 404
call PATCH "/clients/$ALICE/profile/incomes/$INC" "$B1" '{"amountCents":130000}'; expect "部分更新收入" 200
expect_eq "只改了金额，描述不变" "$(echo "$BODY_OUT" | json "d['description']")" Flat
call PATCH "/clients/$BOB/profile/incomes/$INC" "$B2" '{"amountCents":1}'; expect "用别的客户的 itemId 越权 → 404" 404
call GET "/clients/$ALICE/profile/household" "$B1"; AMY=$(echo "$BODY_OUT" | json "[h['id'] for h in d if h['name']=='Amy Anderson'][0]")
call PATCH "/clients/$ALICE/profile/household/$AMY" "$B1" '{"name":"Amy A."}'; expect "更新家庭成员" 200
expect_eq "未传的 isDependant 没被默认值重置" "$(echo "$BODY_OUT" | json "d['isDependant']")" True
call POST "/clients/$ALICE/profile/household" "$B1" '{"name":"Pat","relationship":"PARENT","dateOfBirth":"1960-02-03"}'
expect "新增家庭成员（带日期）" 201; PAT=$(echo "$BODY_OUT" | json "d['id']")
expect_eq "isDependant 缺省为 false" "$(echo "$BODY_OUT" | json "d['isDependant']")" False
call POST "/clients/$ALICE/profile/household" "$B1" '{"name":"Bad","relationship":"PARENT","dateOfBirth":"not-a-date"}'; expect "日期非法 400" 400
call DELETE "/clients/$ALICE/profile/household/$PAT" "$B1"; expect "删除家庭成员" 204
call DELETE "/clients/$ALICE/profile/incomes/$INC" "$B1"; expect "删除收入" 204

echo "# 贷款申请"
call GET "/clients/$ALICE/applications" "$B1"; expect "列出申请" 200
SEEDAPP=$(echo "$BODY_OUT" | json "d[0]['id']")
call GET "/applications/$SEEDAPP" "$B2"; expect "其他经纪人读申请 → 404" 404
call GET "/applications/$SEEDAPP" "$SAM"; expect "其他客户读申请 → 404" 404
call POST "/clients/$ALICE/applications" "$SAM" '{}'; expect "客户不能建申请 403" 403
call POST "/clients/$ALICE/applications" "$B2" '{}'; expect "其他经纪人建申请 404" 404
call POST "/clients/$ALICE/applications" "$B1" '{}'; expect "新建空草稿" 201; APP=$(echo "$BODY_OUT" | json "d['id']")
expect_eq "状态为 DRAFT" "$(echo "$BODY_OUT" | json "d['status']")" DRAFT
call PATCH "/applications/$APP" "$B1" '{"purpose":"PURCHASE","termYears":0}'; expect "草稿里的非法值也拦截 400" 400
call PATCH "/applications/$APP" "$B1" '{"purpose":"PURCHASE","propertyAddress":"2 Test Rd","propertyValueCents":80000000}'; expect "保存部分草稿" 200
call POST "/applications/$APP/submit" "$B1"; expect "字段不全不能提交 400" 400
call PATCH "/applications/$APP" "$B1" '{"loanAmountCents":90000000,"termYears":30}'; expect "继续补充草稿" 200
call POST "/applications/$APP/submit" "$B1"; expect "贷款额超过房价不能提交 400" 400
call PATCH "/applications/$APP" "$B1" '{"loanAmountCents":60000000}'; expect "修正贷款额" 200
call POST "/applications/$APP/submit" "$B2"; expect "其他经纪人提交 → 404" 404
call POST "/applications/$APP/submit" "$B1"; expect "完整草稿可提交" 200
expect_eq "状态为 SUBMITTED" "$(echo "$BODY_OUT" | json "d['status']")" SUBMITTED
call PATCH "/applications/$APP" "$B1" '{"notes":"x"}'; expect "提交后不能修改 409" 409
call POST "/applications/$APP/submit" "$B1"; expect "不能重复提交 409" 409
call DELETE "/applications/$APP" "$B1"; expect "已提交的不能删除 409" 409
call POST "/clients/$ALICE/applications" "$B1" '{"notes":"temp"}'; TMP=$(echo "$BODY_OUT" | json "d['id']")
call DELETE "/applications/$TMP" "$B1"; expect "删除草稿" 204

# ==== MODULE ASSERTIONS ====

echo
if [ "$fails" -eq 0 ]; then echo "ALL PASSED ($total checks)"; else echo "$fails of $total FAILED"; exit 1; fi
