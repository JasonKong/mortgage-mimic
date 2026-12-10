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

# ==== MODULE ASSERTIONS ====

echo
if [ "$fails" -eq 0 ]; then echo "ALL PASSED ($total checks)"; else echo "$fails of $total FAILED"; exit 1; fi
