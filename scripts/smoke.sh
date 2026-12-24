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
call GET /health ""; expect "健康检查无需登录" 200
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
call GET "/clients/$ALICE/profile/household" "$B1"; AMY=$(echo "$BODY_OUT" | json "[h['id'] for h in d if h['relationship']=='CHILD'][0]")
call PATCH "/clients/$ALICE/profile/household/$AMY" "$B1" '{"name":"Temp Name"}'; expect "更新家庭成员" 200
expect_eq "未传的 isDependant 没被默认值重置" "$(echo "$BODY_OUT" | json "d['isDependant']")" True
call PATCH "/clients/$ALICE/profile/household/$AMY" "$B1" '{"name":"Amy Anderson"}'  # 还原，保证脚本可重复运行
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

echo "# 文件上传（预签名直传）"
PAYLOAD="%PDF-1.4 smoke test payload"; SIZE=${#PAYLOAD}
DOC_BODY="{\"kind\":\"ID\",\"filename\":\"passport scan (1).pdf\",\"contentType\":\"application/pdf\",\"sizeBytes\":$SIZE}"
call POST "/clients/$ALICE/documents" "$B2" "$DOC_BODY"; expect "其他经纪人登记文档 → 404" 404
call POST "/clients/$ALICE/documents" "$SAM" "$DOC_BODY"; expect "其他客户登记文档 → 404" 404
call POST "/clients/$ALICE/documents" "$B1" '{"kind":"ID","filename":"a.zip","contentType":"application/zip","sizeBytes":10}'; expect "不允许的文件类型 400" 400
call POST "/clients/$ALICE/documents" "$B1" '{"kind":"ID","filename":"big.pdf","contentType":"application/pdf","sizeBytes":10485761}'; expect "超过 10MB 400" 400
call POST "/clients/$ALICE/documents" "$B1" "{\"kind\":\"ID\",\"filename\":\"x.pdf\",\"contentType\":\"application/pdf\",\"sizeBytes\":10,\"applicationId\":\"$(echo 00000000-0000-4000-8000-000000000000)\"}"; expect "applicationId 不属于该客户 400" 400
call POST "/clients/$ALICE/documents" "$B1" "$DOC_BODY"; expect "登记文档（broker）" 201
DOC=$(echo "$BODY_OUT" | json "d['document']['id']"); UP=$(echo "$BODY_OUT" | json "d['upload']['url']")
expect_eq "文档初始状态 PENDING_UPLOAD" "$(echo "$BODY_OUT" | json "d['document']['status']")" PENDING_UPLOAD
case "$UP" in http://localhost:9090/*) echo "  ok   预签名 URL 指向浏览器可访问的地址";; *) echo "  FAIL 预签名 URL host 不对: $UP"; fails=$((fails+1));; esac; total=$((total+1))
call POST "/documents/$DOC/complete" "$B1"; expect "还没上传就确认 → 422" 422
call GET "/documents/$DOC/download-url" "$B1"; expect "未上传完成不能下载 404" 404
PUT_STATUS=$(curl -s -o /dev/null -w '%{http_code}' -X PUT "$UP" -H 'Content-Type: application/pdf' --data-binary "$PAYLOAD")
expect_eq "直传对象存储" "$PUT_STATUS" 200
call POST "/documents/$DOC/complete" "$B2"; expect "其他经纪人确认 → 404" 404
call POST "/documents/$DOC/complete" "$B1"; expect "确认上传" 200
expect_eq "状态变为 UPLOADED" "$(echo "$BODY_OUT" | json "d['status']")" UPLOADED
call GET "/documents/$DOC/download-url" "$B1"; expect "取下载链接" 200
DL=$(echo "$BODY_OUT" | json "d['url']")
expect_eq "下载内容与上传一致" "$(curl -s "$DL")" "$PAYLOAD"
call GET "/documents/$DOC/download-url" "$B2"; expect "其他经纪人取下载链接 → 404" 404
call GET "/documents/$DOC/download-url" "$SAM"; expect "其他客户取下载链接 → 404" 404
call GET "/clients/$ALICE/documents" "$B1"; expect "列出文档" 200
call POST "/clients/$SAMC/documents" "$SAM" "$DOC_BODY"; expect "客户给自己上传材料" 201; SDOC=$(echo "$BODY_OUT" | json "d['document']['id']")
call DELETE "/documents/$SDOC" "$SAM"; expect "客户不能删除文档 403" 403
call DELETE "/documents/$SDOC" "$B1"; expect "经纪人删除文档（含未上传的）" 204
# 攻击场景：声明 27 字节，实际传 5 字节 → 确认时必须被拒绝并清理
call POST "/clients/$ALICE/documents" "$B1" "$DOC_BODY"; BAD=$(echo "$BODY_OUT" | json "d['document']['id']"); BADUP=$(echo "$BODY_OUT" | json "d['upload']['url']")
curl -s -o /dev/null -X PUT "$BADUP" -H 'Content-Type: application/pdf' --data-binary "tiny!"
call POST "/documents/$BAD/complete" "$B1"; expect "大小与声明不符 → 422" 422
call GET "/documents/$BAD/download-url" "$B1"; expect "不符的记录已被清理 404" 404
# 浏览器直传需要对象存储允许跨域预检
CORS=$(curl -s -D - -o /dev/null -X OPTIONS "$UP" -H 'Origin: http://localhost:3000' -H 'Access-Control-Request-Method: PUT' -H 'Access-Control-Request-Headers: content-type' | tr -d '\r' | grep -i '^access-control-allow-origin' || true)
total=$((total+1)); if [ -n "$CORS" ]; then echo "  ok   对象存储允许跨域预检 ($CORS)"; else echo "  FAIL 对象存储没有返回 CORS 头，浏览器无法直传"; fails=$((fails+1)); fi
call DELETE "/documents/$DOC" "$B1"; expect "删除已上传文档" 204
call GET "/documents/$DOC/download-url" "$B1"; expect "删除后无法下载 404" 404

# ==== MODULE ASSERTIONS ====

# ---------------- 阶段 2 ----------------
MAILPIT="${MAILPIT:-http://localhost:8026}"
# wait_for "说明" 超时秒数 命令... ：轮询直到命令成功（worker 是异步的，结果不会立刻出现）
wait_for() {
  local desc="$1" limit="$2" cond="$3" i=0
  total=$((total+1))
  while [ "$i" -lt "$limit" ]; do
    if eval "$cond" >/dev/null 2>&1; then echo "  ok   $desc (${i}s)"; return 0; fi
    sleep 1; i=$((i+1))
  done
  echo "  FAIL $desc: ${limit}s 内没有出现"; fails=$((fails+1)); return 1
}
unread() { call GET /notifications/unread-count "$1"; echo "$BODY_OUT" | json "d['count']"; }
mail_to() { curl -s "$MAILPIT/api/v1/search?query=$(python3 -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1]))" "to:$1")" ; }
has_mail() { [ "$(mail_to "$1" | json "d['messages_count']")" != 0 ]; }

echo "# 状态机与看板"
call POST "/applications/$APP/transition" "$B1" '{"to":"APPROVED"}'; expect "不能跳过中间状态 409" 409
call POST "/applications/$APP/transition" "$B1" '{"to":"DRAFT"}'; expect "不能回到草稿 400" 400
call POST "/applications/$APP/transition" "$B1" '{"to":"NOPE"}'; expect "未知状态 400" 400
call POST "/applications/$APP/transition" "$SAM" '{"to":"DOCUMENT_REVIEW"}'; expect "客户不能推进状态 403" 403
call POST "/applications/$APP/transition" "$B2" '{"to":"DOCUMENT_REVIEW"}'; expect "其他经纪人推进 → 404" 404
call POST "/applications/$SEEDAPP/transition" "$B1" '{"to":"DOCUMENT_REVIEW"}'; expect "草稿不能直接推进（必须走提交）400" 400
B1_UNREAD0=$(unread "$B1")
call POST "/applications/$APP/transition" "$ADMIN" '{"to":"DOCUMENT_REVIEW","note":"材料齐全，开始审核"}'; expect "管理员推进：SUBMITTED → DOCUMENT_REVIEW" 200
expect_eq "状态已变更" "$(echo "$BODY_OUT" | json "d['status']")" DOCUMENT_REVIEW
call GET /applications "$B1"; expect "看板列表" 200
expect_eq "broker1 的看板包含该申请" "$(echo "$BODY_OUT" | json "any(a['id']=='$APP' for a in d)")" True
expect_eq "看板项带客户名" "$(echo "$BODY_OUT" | json "[a['client']['name'] for a in d if a['id']=='$APP'][0]")" "Alice Anderson"
call GET /applications "$B2"; expect_eq "broker2 的看板看不到别人的申请" "$(echo "$BODY_OUT" | json "any(a['id']=='$APP' for a in d)")" False
call GET "/applications?status=DOCUMENT_REVIEW" "$B1"; expect_eq "按状态筛选" "$(echo "$BODY_OUT" | json "all(a['status']=='DOCUMENT_REVIEW' for a in d) and len(d)>=1")" True
call GET "/applications?q=alice" "$B1"; expect_eq "按客户名筛选（不区分大小写）" "$(echo "$BODY_OUT" | json "len(d)>=1 and all('alice' in a['client']['name'].lower() for a in d)")" True
call GET "/applications?q=zzzz-nobody" "$B1"; expect_eq "无匹配返回空" "$(echo "$BODY_OUT" | json "len(d)")" 0
call GET "/applications?status=BOGUS" "$B1"; expect "筛选参数非法 400" 400
call GET /applications "$SAM"; expect "客户也能看到自己的申请列表" 200
expect_eq "客户看不到别人的申请" "$(echo "$BODY_OUT" | json "any(a['id']=='$APP' for a in d)")" False
call POST "/applications/$APP/transition" "$B1" '{"to":"SUBMITTED_TO_LENDER"}'; expect "DOCUMENT_REVIEW → SUBMITTED_TO_LENDER" 200
call POST "/applications/$APP/transition" "$B1" '{"to":"CONDITIONALLY_APPROVED"}'; expect "→ CONDITIONALLY_APPROVED" 200
call POST "/applications/$APP/transition" "$B1" '{"to":"SETTLED"}'; expect "有条件批准不能直接放款 409" 409
call POST "/applications/$APP/transition" "$B1" '{"to":"APPROVED"}'; expect "→ APPROVED" 200
call POST "/applications/$APP/transition" "$B1" '{"to":"SETTLED"}'; expect "→ SETTLED" 200
call POST "/applications/$APP/transition" "$B1" '{"to":"DECLINED"}'; expect "终态不能再流转 409" 409

echo "# 审计日志"
call GET "/applications/$APP/history" "$B1"; expect "申请时间线" 200
expect_eq "时间线包含全部 6 次状态变化" "$(echo "$BODY_OUT" | json "len([e for e in d if e['action'] in ('application.submit','application.transition')])")" 6
expect_eq "时间线记录了操作人姓名" "$(echo "$BODY_OUT" | json "[e['actorName'] for e in d if e['after'] and e['after'].get('status')=='DOCUMENT_REVIEW'][0]")" "$(call GET /auth/me "$ADMIN"; echo "$BODY_OUT" | json "d['name']")"
expect_eq "记录了变更前后的状态" "$(echo "$BODY_OUT" | json "[(e['before']['status'],e['after']['status']) for e in d if e['after'] and e['after'].get('status')=='DOCUMENT_REVIEW'][0]")" "('SUBMITTED', 'DOCUMENT_REVIEW')"
expect_eq "记录了备注" "$(echo "$BODY_OUT" | json "[e['meta']['note'] for e in d if e['after'] and e['after'].get('status')=='DOCUMENT_REVIEW'][0]")" "材料齐全，开始审核"
expect_eq "被拒绝的非法流转没有留下审计记录" "$(echo "$BODY_OUT" | json "len([e for e in d if e['action']=='application.transition' and e['after']['status'] in ('DRAFT','DECLINED')])")" 0
call GET "/applications/$APP/history" "$B2"; expect "其他经纪人读时间线 → 404" 404
call GET "/applications/$APP/history" "$SAM"; expect "客户不能读审计 403" 403
call GET "/clients/$ALICE/audit" "$B1"; expect "客户维度审计" 200
expect_eq "审计里包含 Phase 1 的写操作（档案/文档）" "$(echo "$BODY_OUT" | json "all(k in [e['action'] for e in d] for k in ['profile.create','document.create','document.complete'])")" True
expect_eq "审计里不含密码哈希" "$(echo "$BODY_OUT" | grep -c passwordHash)" 0
call GET "/clients/$ALICE/audit" "$B2"; expect "其他经纪人读客户审计 → 404" 404
call POST /auth/login "" '{"email":"admin@mimic.test","password":"wrong-password"}'
call POST /auth/login "" '{"email":"nobody@mimic.test","password":"whatever12"}'
DB_EXEC=(docker compose exec -T db psql -U mimic -d mimic -At)
expect_eq "登录失败也被记录" "$("${DB_EXEC[@]}" -c "select count(*)>0 from audit_events where action='auth.login_failed'")" t
expect_eq "登录失败的审计不含密码" "$("${DB_EXEC[@]}" -c "select count(*) from audit_events where meta::text ilike '%wrong-password%' or meta::text ilike '%whatever12%'")" 0
for stmt in "update audit_events set action='x'" "delete from audit_events" "truncate audit_events"; do
  OUT=$("${DB_EXEC[@]}" -c "$stmt" 2>&1 || true); total=$((total+1))
  case "$OUT" in *append-only*) echo "  ok   数据库拒绝: $stmt";; *) echo "  FAIL 数据库没有拒绝: $stmt → $OUT"; fails=$((fails+1));; esac
done

echo "# 异步任务：通知与邮件（worker）"
call GET "/clients/$ALICE" "$B1"; ALICE_EMAIL=$(echo "$BODY_OUT" | json "d['email']")
wait_for "broker 收到状态变更的站内通知" 20 '[ "$(unread "$B1")" -gt "$B1_UNREAD0" ]'
call GET /notifications "$B1"; expect "通知列表" 200
expect_eq "通知内容包含状态名" "$(echo "$BODY_OUT" | json "any('材料审核中' in n['title'] for n in d)")" True
NID=$(echo "$BODY_OUT" | json "[n['id'] for n in d if n['readAt'] is None][0]")
wait_for "客户邮箱收到状态变更邮件（Mailpit）" 20 'has_mail "$ALICE_EMAIL"'
call POST "/notifications/$NID/read" "$B2"; expect "不能标记别人的通知 → 404" 404
call POST "/notifications/$NID/read" "$B1"; expect "标记已读" 204
call POST /notifications/read-all "$B1"; expect "全部已读" 204
expect_eq "未读数归零" "$(unread "$B1")" 0

echo "# 异步任务：文档处理"
sha() { printf '%s' "$1" | python3 -c "import sys,hashlib;print(hashlib.sha256(sys.stdin.buffer.read()).hexdigest())"; }
upload_doc() { # upload_doc 内容 类型 → 设置 UDOC
  local content="$1" type="$2"
  call POST "/clients/$ALICE/documents" "$B1" "{\"kind\":\"OTHER\",\"filename\":\"p.bin\",\"contentType\":\"$type\",\"sizeBytes\":${#content}}"
  UDOC=$(echo "$BODY_OUT" | json "d['document']['id']")
  curl -s -o /dev/null -X PUT "$(echo "$BODY_OUT" | json "d['upload']['url']")" -H "Content-Type: $type" --data-binary "$content"
  call POST "/documents/$UDOC/complete" "$B1"
}
doc_field() { call GET "/clients/$ALICE/documents" "$B1"; echo "$BODY_OUT" | json "[x['$2'] for x in d if x['id']=='$1'][0]"; }
GOOD="%PDF-1.7 real pdf body"; upload_doc "$GOOD" application/pdf; GOODDOC=$UDOC; expect "上传真实 PDF 并确认" 200
wait_for "后台算出 sha256" 20 '[ "$(doc_field "$GOODDOC" sha256)" != None ]'
expect_eq "sha256 正确" "$(doc_field "$GOODDOC" sha256)" "$(sha "$GOOD")"
expect_eq "文件头与声明类型一致 → contentVerified" "$(doc_field "$GOODDOC" contentVerified)" True
FAKE="MZ-not-really-a-pdf!!"; upload_doc "$FAKE" application/pdf; FAKEDOC=$UDOC; expect "声明 PDF 但内容不是（大小/类型头都对）能通过确认" 200
wait_for "伪造文件也被处理" 20 '[ "$(doc_field "$FAKEDOC" sha256)" != None ]'
expect_eq "文件头不符 → contentVerified=false" "$(doc_field "$FAKEDOC" contentVerified)" False
call DELETE "/documents/$GOODDOC" "$B1"; call DELETE "/documents/$FAKEDOC" "$B1"

echo "# 备注与待办"
call POST "/clients/$ALICE/notes" "$B1" '{"body":"客户倾向浮动利率"}'; expect "添加内部备注" 201
call POST "/clients/$ALICE/notes" "$B1" '{"body":""}'; expect "空备注 400" 400
call POST "/clients/$ALICE/notes" "$SAM" '{"body":"x"}'; expect "客户不能写备注 403" 403
call POST "/clients/$ALICE/notes" "$B2" '{"body":"x"}'; expect "其他经纪人写备注 → 404" 404
call GET "/clients/$ALICE/notes" "$B1"; expect "备注列表" 200
expect_eq "备注带作者名" "$(echo "$BODY_OUT" | json "d[0]['authorName']")" "$(call GET /auth/me "$B1"; echo "$BODY_OUT" | json "d['name']")"
call GET "/clients/$SAMC/notes" "$SAM"; expect "客户看不到内部备注 403" 403
PAST=$(python3 -c "import datetime;print((datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(minutes=5)).strftime('%Y-%m-%dT%H:%M:%S.000Z'))")
FUTURE=$(python3 -c "import datetime;print((datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(days=3)).strftime('%Y-%m-%dT%H:%M:%S.000Z'))")
call POST "/clients/$ALICE/tasks" "$B1" '{"title":"x","dueAt":"tomorrow"}'; expect "dueAt 格式非法 400" 400
call POST "/clients/$ALICE/tasks" "$B1" "{\"title\":\"催收工资单\",\"dueAt\":\"$PAST\"}"; expect "创建已到期的待办" 201; T1=$(echo "$BODY_OUT" | json "d['id']")
call POST "/clients/$ALICE/tasks" "$B1" "{\"title\":\"回访\",\"dueAt\":\"$FUTURE\"}"; expect "创建未到期的待办" 201; T2=$(echo "$BODY_OUT" | json "d['id']")
call POST "/clients/$ALICE/tasks" "$SAM" '{"title":"x"}'; expect "客户不能建待办 403" 403
call GET /tasks "$B1"; expect "我的待办" 200
expect_eq "待办里有这两条" "$(echo "$BODY_OUT" | json "all(k in [t['id'] for t in d] for k in ['$T1','$T2'])")" True
call GET /tasks "$B2"; expect_eq "其他经纪人看不到" "$(echo "$BODY_OUT" | json "any(t['id']=='$T1' for t in d)")" False
call PATCH "/tasks/$T1" "$B2" '{"done":true}'; expect "其他经纪人改待办 → 404" 404
B1_UNREAD1=$(unread "$B1")
wait_for "定时任务为到期待办发出提醒（每分钟扫描一次）" 90 '[ "$(unread "$B1")" -gt "$B1_UNREAD1" ]'
call GET /notifications "$B1"
expect_eq "提醒的是到期的那条，不是未到期的" "$(echo "$BODY_OUT" | json "any('催收工资单' in n['title'] for n in d) and not any('回访' in n['title'] for n in d)")" True
# 通知跨次运行会累积，所以比较「首次提醒后」与「再等一个扫描周期后」的数量
REM_BEFORE=$(call GET /notifications "$B1"; echo "$BODY_OUT" | json "len([n for n in d if '催收工资单' in n['title']])")
sleep 65; expect_eq "同一待办不会重复提醒" "$(call GET /notifications "$B1"; echo "$BODY_OUT" | json "len([n for n in d if '催收工资单' in n['title']])")" "$REM_BEFORE"
call PATCH "/tasks/$T1" "$B1" '{"done":true}'; expect "完成待办" 200
expect_eq "doneAt 已设置" "$(echo "$BODY_OUT" | json "d['doneAt'] is not None")" True
call PATCH "/tasks/$T1" "$B1" '{"done":false}'; expect "重新打开" 200
call DELETE "/tasks/$T1" "$B1"; expect "删除待办" 204
call DELETE "/tasks/$T2" "$B1"; expect "删除待办 2" 204

echo "# 邀请客户开通登录"
INV_EMAIL="invitee-$(date +%s)@example.test"
call POST /clients "$B1" "{\"name\":\"Ivy Invitee\",\"email\":\"$INV_EMAIL\"}"; IVY=$(echo "$BODY_OUT" | json "d['id']")
call POST "/clients/$IVY/invite" "$SAM"; expect "客户不能发邀请 403" 403
call POST "/clients/$IVY/invite" "$B2"; expect "其他经纪人发邀请 → 404" 404
call POST "/clients/$IVY/invite" "$B1"; expect "发送邀请" 200
wait_for "邀请邮件送达 Mailpit" 20 'has_mail "$INV_EMAIL"'
MSG=$(mail_to "$INV_EMAIL" | json "d['messages'][0]['ID']")
TOKEN=$(curl -s "$MAILPIT/api/v1/message/$MSG" | json "__import__('re').search(r'token=([A-Za-z0-9_-]+)', d['Text']).group(1)")
expect_eq "邮件里有链接令牌" "$([ ${#TOKEN} -ge 20 ] && echo yes)" yes
expect_eq "库里只存哈希、不存原始令牌" "$("${DB_EXEC[@]}" -c "select count(*) from invitations where \"tokenHash\"='$TOKEN'")" 0
call POST /auth/accept-invite "" '{"token":"not-a-real-token-not-a-real-token","password":"Passw0rd!new"}'; expect "无效令牌 401" 401
call POST /auth/accept-invite "" "{\"token\":\"$TOKEN\",\"password\":\"short\"}"; expect "密码太短 400" 400
call POST /auth/accept-invite "" "{\"token\":\"$TOKEN\",\"password\":\"Passw0rd!new\"}"; expect "凭令牌开通账号" 200
IVY_TOKEN=$(echo "$BODY_OUT" | json "d['accessToken']")
expect_eq "新账号角色是 CLIENT" "$(echo "$BODY_OUT" | json "d['user']['role']")" CLIENT
call GET /clients "$IVY_TOKEN"; expect_eq "新客户只看到自己的档案" "$(echo "$BODY_OUT" | json "[c['id'] for c in d]")" "['$IVY']"
call GET "/clients/$ALICE" "$IVY_TOKEN"; expect "新客户看不到别人 → 404" 404
call POST /auth/accept-invite "" "{\"token\":\"$TOKEN\",\"password\":\"Passw0rd!new\"}"; expect "令牌只能用一次 401" 401
call POST "/clients/$IVY/invite" "$B1"; expect "已开通的客户不能重复邀请 409" 409
call DELETE "/clients/$IVY" "$B1"; expect "清理测试客户" 204
expect_eq "删除客户后审计记录仍在" "$("${DB_EXEC[@]}" -c "select count(*)>0 from audit_events where \"clientId\"='$IVY' and action='client.create'")" t

echo "# 阶段 3：产品库、匹配与还款能力"
pay() { python3 -I -c "
from decimal import Decimal as D, getcontext, ROUND_HALF_UP
getcontext().prec=40
P=D($1); r=D($2)/D(120000); n=$3*12
x=P*r/(1-(1+r)**-n) if r else P/n
print(int(x.quantize(D(1), rounding=ROUND_HALF_UP)))"; }
call GET /products "" ; expect "产品列表需要登录" 401
call GET /products "$SAM"; expect "客户不能看产品库 403" 403
call GET /products "$B1"; expect "经纪人看产品列表" 200
expect_eq "6 个在售产品" "$(echo "$BODY_OUT" | json "len(d)")" 6
KIWI2=$(echo "$BODY_OUT" | json "[p['id'] for p in d if p['name']=='2 年固定'][0]")
HIGH=$(echo "$BODY_OUT" | json "[p['id'] for p in d if p['name']=='高端套餐'][0]")
call PATCH "/products/$KIWI2" "$B1" '{"rateBps":700}'; expect "经纪人不能改利率 403" 403
call PATCH "/products/$KIWI2" "$ADMIN" '{"rateBps":5000}'; expect "利率超范围 400" 400
call PATCH "/products/$KIWI2" "$ADMIN" '{}'; expect "空更新 400" 400
call PATCH "/products/$KIWI2" "$ADMIN" '{"rateBps":6.5}'; expect "利率必须是整数基点 400" 400
call PATCH "/products/00000000-0000-4000-8000-000000000000" "$ADMIN" '{"rateBps":700}'; expect "不存在的产品 404" 404

call GET "/applications/$SEEDAPP/product-matches" "$B1"; expect "产品匹配" 200
expect_eq "场景 LVR = 贷款/物业价值" "$(echo "$BODY_OUT" | json "d['scenario']['lvr']")" 50
expect_eq "6 个产品都参与匹配" "$(echo "$BODY_OUT" | json "len(d['matches'])")" 6
expect_eq "合格的排在不合格前面" "$(echo "$BODY_OUT" | json "[m['eligible'] for m in d['matches']]==sorted([m['eligible'] for m in d['matches']], reverse=True)")" True
expect_eq "至少有合格也有不合格的产品" "$(echo "$BODY_OUT" | json "{m['eligible'] for m in d['matches']}=={True,False}")" True
expect_eq "不合格的产品给出具体原因（最低贷款额）" "$(echo "$BODY_OUT" | json "any('\$500,000' in f['message'] for m in d['matches'] if not m['eligible'] for f in m['failures'])")" True
expect_eq "合格产品没有失败原因" "$(echo "$BODY_OUT" | json "all(m['failures']==[] for m in d['matches'] if m['eligible'])")" True
expect_eq "月供与独立计算（Python Decimal）一致" "$(echo "$BODY_OUT" | json "[m['monthlyRepaymentCents'] for m in d['matches'] if m['product']['name']=='2 年固定'][0]")" "$(pay 40000000 599 30)"
expect_eq "仅付利息产品的月供 = 本金 × 月利率" "$(echo "$BODY_OUT" | json "[m['monthlyRepaymentCents'] for m in d['matches'] if m['product']['repayment']=='IO'][0]")" "$(python3 -I -c "print(round(40000000*689/120000))")"
expect_eq "合格组内按前 5 年成本升序" "$(echo "$BODY_OUT" | json "(lambda c: c==sorted(c))([m['fiveYearCostCents'] for m in d['matches'] if m['eligible']])")" True
call GET "/applications/$SEEDAPP/product-matches" "$B2"; expect "其他经纪人 → 404" 404
call GET "/applications/$SEEDAPP/product-matches" "$SAM"; expect "客户不能匹配产品 403" 403
call POST "/clients/$ALICE/applications" "$B1" '{}'; EMPTYAPP=$(echo "$BODY_OUT" | json "d['id']")
call GET "/applications/$EMPTYAPP/product-matches" "$B1"; expect "信息不全的申请不能匹配 422" 422
call DELETE "/applications/$EMPTYAPP" "$B1"

# 规则是数据：改档案，结果随之变化
call POST "/clients/$ALICE/profile/incomes" "$B1" '{"type":"SELF_EMPLOYED","description":"Side business","amountCents":1000000,"frequency":"ANNUAL"}'; SEINC=$(echo "$BODY_OUT" | json "d['id']")
call GET "/applications/$SEEDAPP/product-matches" "$B1"
expect_eq "加入自雇收入后，不接受自雇的产品给出对应原因" "$(echo "$BODY_OUT" | json "any(f['field']=='hasSelfEmployedIncome' for m in d['matches'] for f in m['failures'])")" True
call DELETE "/clients/$ALICE/profile/incomes/$SEINC" "$B1"
call GET "/applications/$SEEDAPP/product-matches" "$B1"
expect_eq "删除后该原因消失" "$(echo "$BODY_OUT" | json "any(f['field']=='hasSelfEmployedIncome' for m in d['matches'] for f in m['failures'])")" False

# 管理员调整利率：匹配结果立即反映，并进入审计
call PATCH "/products/$KIWI2" "$ADMIN" '{"rateBps":720}'; expect "管理员改利率" 200
call GET "/applications/$SEEDAPP/product-matches" "$B1"
expect_eq "新利率生效（月供按 7.20% 重算）" "$(echo "$BODY_OUT" | json "[m['monthlyRepaymentCents'] for m in d['matches'] if m['product']['id']=='$KIWI2'][0]")" "$(pay 40000000 720 30)"
expect_eq "利率修改写入了审计" "$("${DB_EXEC[@]}" -c "select count(*) from audit_events where action='product.update' and \"entityId\"='$KIWI2' and (after->>'rateBps')='720' and (before->>'rateBps')='599'")" 1
call PATCH "/products/$HIGH" "$ADMIN" '{"active":false}'; expect "下架产品" 200
call GET /products "$B1"; expect_eq "经纪人看不到下架产品" "$(echo "$BODY_OUT" | json "len(d)")" 5
call GET /products "$ADMIN"; expect_eq "管理员仍能看到" "$(echo "$BODY_OUT" | json "len(d)")" 6
call GET "/applications/$SEEDAPP/product-matches" "$B1"; expect_eq "下架产品不参与匹配" "$(echo "$BODY_OUT" | json "len(d['matches'])")" 5
call PATCH "/products/$KIWI2" "$ADMIN" '{"rateBps":599}'; call PATCH "/products/$HIGH" "$ADMIN" '{"active":true}'

# 规则数据损坏时必须按「不合格」处理（fail closed），而不是放行
"${DB_EXEC[@]}" -c "update products set rules='[{\"field\":\"lvr\",\"op\":\"banana\",\"value\":1,\"message\":\"x\"}]' where id='$HIGH'" >/dev/null
call GET "/applications/$SEEDAPP/product-matches" "$B1"
expect_eq "规则无效的产品被判不合格" "$(echo "$BODY_OUT" | json "[m['eligible'] for m in d['matches'] if m['product']['id']=='$HIGH'][0]")" False
expect_eq "并给出原因" "$(echo "$BODY_OUT" | json "any('规则配置无效' in f['message'] for m in d['matches'] if m['product']['id']=='$HIGH' for f in m['failures'])")" True
make -s seed >/dev/null 2>&1

echo "# 还款能力"
call GET "/clients/$ALICE/capacity?rateBps=649" "$B1"; expect "最大可贷额" 200
CAP=$(echo "$BODY_OUT" | json "d['maxLoanCents']")
total=$((total+1)); if [ "$CAP" -gt 0 ]; then echo "  ok   最大可贷额 > 0 ($CAP)"; else echo "  FAIL 最大可贷额应 > 0"; fails=$((fails+1)); fi
expect_eq "评估利率 = 利率 + 3% 缓冲" "$(echo "$BODY_OUT" | json "d['assessmentRateBps']")" 949
call GET "/clients/$ALICE/capacity?rateBps=400" "$B1"; LOW=$(echo "$BODY_OUT" | json "d['maxLoanCents']")
call GET "/clients/$ALICE/capacity?rateBps=900" "$B1"; HIGHR=$(echo "$BODY_OUT" | json "d['maxLoanCents']")
total=$((total+1)); if [ "$LOW" -gt "$CAP" ] && [ "$CAP" -gt "$HIGHR" ]; then echo "  ok   利率越高可贷额越低 ($LOW > $CAP > $HIGHR)"; else echo "  FAIL 可贷额应随利率下降: $LOW $CAP $HIGHR"; fails=$((fails+1)); fi
call GET "/clients/$ALICE/capacity?rateBps=abc" "$B1"; expect "利率参数非法 400" 400
call GET "/clients/$ALICE/capacity" "$B1"; expect "缺少利率参数 400" 400
call GET "/clients/$ALICE/capacity?rateBps=649" "$B2"; expect "其他经纪人 → 404" 404
call GET "/clients/$ALICE/capacity?rateBps=649" "$SAM"; expect "客户不能查可贷额 403" 403

echo "# 阶段 4：回调安全"
PROVIDERS="${PROVIDERS:-http://localhost:4010}"
control() { curl -s -X PUT "$PROVIDERS/_control" -d "$1" >/dev/null; }
provider_requests() { curl -s "$PROVIDERS/_control" | json "d['requests']"; }
# 用 openssl 独立计算签名（不复用应用代码）
hook() { # hook 提供方 请求体 [密钥] [时间戳]
  local body="$2" key="${3:-dev-webhook-$1}" ts="${4:-$(date +%s)}" sig
  sig=$(printf '%s.%s' "$ts" "$body" | openssl dgst -sha256 -hmac "$key" | awk '{print $NF}')
  STATUS=$(curl -s -o /tmp/smoke_body -w '%{http_code}' -X POST "$API/webhooks/$1" -H 'content-type: application/json' \
    -H "x-timestamp: $ts" -H "x-signature: $sig" --data-binary "$body"); BODY_OUT=$(cat /tmp/smoke_body)
}
FAKE_EVENT='{"eventId":"e-unknown","caseId":"c","externalRef":"00000000-0000-4000-8000-000000000000","outcome":"APPROVE"}'
call POST /webhooks/lender "" "$FAKE_EVENT"; expect "没有签名 401" 401
hook lender "$FAKE_EVENT" wrong-secret; expect "密钥错误 401" 401
hook lender "$FAKE_EVENT" dev-webhook-kyc; expect "拿别的提供方的密钥 401" 401
hook lender "$FAKE_EVENT" dev-webhook-lender $(($(date +%s)-600)); expect "过期时间戳（重放）401" 401
hook nobody "$FAKE_EVENT"; expect "未知提供方 404" 404
hook lender '{"hello":1}'; expect "签名正确但内容不合法 400" 400
hook lender "$FAKE_EVENT"; expect "引用不存在的请求 404" 404
expect_eq "处理失败的事件没有被记成已处理" "$("${DB_EXEC[@]}" -c "select count(*) from webhook_events where \"eventId\"='e-unknown'")" 0

echo "# KYC"
control '{"latencyMinMs":0,"latencyMaxMs":50,"failureRate":0,"callbackDelayMs":2000}'
status_of() { call GET "/clients/$1/integrations" "$B1"; echo "$BODY_OUT" | json "[r['status'] for r in d if r['id']=='$2'][0]"; }
app_status() { call GET "/applications/$1" "$B1"; echo "$BODY_OUT" | json "d['status']"; }
new_app() { # → NAPP：一个处于「材料审核中」的完整申请
  call POST "/clients/$ALICE/applications" "$B1" '{"purpose":"PURCHASE","propertyAddress":"4 Lender Lane","propertyValueCents":80000000,"loanAmountCents":40000000,"termYears":30}'
  NAPP=$(echo "$BODY_OUT" | json "d['id']")
  call POST "/applications/$NAPP/submit" "$B1"; call POST "/applications/$NAPP/transition" "$B1" '{"to":"DOCUMENT_REVIEW"}'
}
call GET /products "$B1"; KIWI2=$(echo "$BODY_OUT" | json "[p['id'] for p in d if p['name']=='2 年固定'][0]"); HIGH=$(echo "$BODY_OUT" | json "[p['id'] for p in d if p['name']=='高端套餐'][0]")
new_app; A1=$NAPP
call POST "/applications/$A1/lender-submission" "$B1" "{\"productId\":\"$KIWI2\"}"; expect "身份核验通过前不能递交放款机构 422" 422
call POST "/clients/$ALICE/kyc" "$SAM"; expect "客户不能发起核验 403" 403
call POST "/clients/$ALICE/kyc" "$B2"; expect "其他经纪人 → 404" 404
call POST "/clients/$ALICE/kyc" "$B1"; expect "发起核验，立即返回 202" 202; KYC=$(echo "$BODY_OUT" | json "d['id']")
call POST "/clients/$ALICE/kyc" "$B1"; expect "进行中不能重复发起 409" 409
wait_for "回调到达后核验通过" 20 '[ "$(status_of $ALICE $KYC)" = SUCCEEDED ]'

echo "# 放款机构递交 → 审批 → 佣金"
call POST "/clients/$ALICE/applications" "$B1" '{}'; DRAFTAPP=$(echo "$BODY_OUT" | json "d['id']")
call POST "/applications/$DRAFTAPP/lender-submission" "$B1" "{\"productId\":\"$KIWI2\"}"; expect "草稿不能递交 409" 409
call POST "/applications/$A1/lender-submission" "$B1" '{"productId":"00000000-0000-4000-8000-000000000000"}'; expect "不存在的产品 400" 400
call POST "/applications/$A1/lender-submission" "$B1" "{\"productId\":\"$HIGH\"}"; expect "不合格的产品 422" 422
call POST "/applications/$A1/lender-submission" "$B2" "{\"productId\":\"$KIWI2\"}"; expect "其他经纪人递交 → 404" 404
call POST "/applications/$A1/lender-submission" "$B1" "{\"productId\":\"$KIWI2\"}"; expect "递交放款机构 202" 202; LREQ=$(echo "$BODY_OUT" | json "d['id']")
wait_for "回调把申请推进到已批准" 30 '[ "$(app_status $A1)" = APPROVED ]'
expect_eq "递交请求成功" "$(status_of $ALICE $LREQ)" SUCCEEDED
call GET "/applications/$A1/history" "$B1"
expect_eq "依次经过：已递交 → 有条件批准 → 批准" "$(echo "$BODY_OUT" | json "[e['after']['status'] for e in sorted(d,key=lambda e:e['at']) if e['action']=='application.transition'][-3:]")" "['SUBMITTED_TO_LENDER', 'CONDITIONALLY_APPROVED', 'APPROVED']"
expect_eq "外部回调触发的变更，操作人是系统" "$(echo "$BODY_OUT" | json "[e['actorId'] for e in d if e['after'] and e['after'].get('status')=='APPROVED'][0]")" None
commission() { call GET /commissions "$B1"; echo "$BODY_OUT" | json "[c['$2'] for c in d if c['applicationId']=='$1'][0]"; }
expect_eq "批准后计提预计佣金" "$(commission $A1 status)" EXPECTED
expect_eq "一次性佣金 = 40 万 × 0.65%" "$(commission $A1 upfrontCents)" 260000
expect_eq "经纪人分成 70%" "$(commission $A1 brokerCents)" 182000
expect_eq "年尾随佣金 0.15%" "$(commission $A1 trailAnnualCents)" 60000
CID=$(commission $A1 id)
call GET /commissions "$B2"; expect_eq "其他经纪人看不到" "$(echo "$BODY_OUT" | json "any(c['applicationId']=='$A1' for c in d)")" False
call GET /commissions "$SAM"; expect "客户不能看佣金 403" 403
call POST "/commissions/$CID/pay" "$B1"; expect "经纪人不能标记付款 403" 403
call POST "/commissions/$CID/pay" "$ADMIN"; expect "放款前不能付款 409" 409

echo "# 电子签名与放款"
call POST "/applications/$DRAFTAPP/esign" "$B1"; expect "未批准不能发起签署 409" 409
call POST "/applications/$A1/esign" "$B1"; expect "发起电子签名 202" 202; EREQ=$(echo "$BODY_OUT" | json "d['id']")
wait_for "签署完成回调" 20 '[ "$(status_of $ALICE $EREQ)" = SUCCEEDED ]'
call POST "/applications/$A1/transition" "$B1" '{"to":"SETTLED"}'; expect "放款" 200
expect_eq "放款后佣金应付" "$(commission $A1 status)" PAYABLE
call POST "/commissions/$CID/pay" "$ADMIN"; expect "管理员标记付款" 200
call POST "/commissions/$CID/pay" "$ADMIN"; expect "不能重复付款 409" 409

echo "# 回调去重与乱序"
control '{"latencyMinMs":0,"latencyMaxMs":50,"failureRate":0,"autoCallback":false}'
new_app; A2=$NAPP
call POST "/applications/$A2/lender-submission" "$B1" "{\"productId\":\"$KIWI2\"}"; R2=$(echo "$BODY_OUT" | json "d['id']")
wait_for "对方受理后状态变为已递交" 20 '[ "$(app_status $A2)" = SUBMITTED_TO_LENDER ]'
EV="{\"eventId\":\"$R2-approve\",\"caseId\":\"c2\",\"externalRef\":\"$R2\",\"outcome\":\"APPROVE\"}"
hook lender "$EV"; expect "批准回调" 200; expect_eq "已应用" "$(echo "$BODY_OUT" | json "d['status']")" applied
hook lender "$EV"; expect "同一事件重投仍返回 200" 200; expect_eq "识别为重复" "$(echo "$BODY_OUT" | json "d['status']")" duplicate
expect_eq "重复投递没有重复计提佣金" "$("${DB_EXEC[@]}" -c "select count(*) from commissions where \"applicationId\"='$A2'")" 1
hook lender "{\"eventId\":\"$R2-late\",\"caseId\":\"c2\",\"externalRef\":\"$R2\",\"outcome\":\"COND_APPROVE\"}"
expect_eq "迟到的旧状态被忽略" "$(echo "$BODY_OUT" | json "d['status']")" ignored
expect_eq "状态没有倒退" "$(app_status $A2)" APPROVED
call POST "/applications/$A2/transition" "$B1" '{"to":"DECLINED"}'; expect "批准后撤销" 200
expect_eq "佣金随之取消" "$(commission $A2 status)" CANCELLED

new_app; A3=$NAPP
call POST "/applications/$A3/lender-submission" "$B1" "{\"productId\":\"$KIWI2\"}"; R3=$(echo "$BODY_OUT" | json "d['id']")
wait_for "已递交" 20 '[ "$(app_status $A3)" = SUBMITTED_TO_LENDER ]'
hook lender "{\"eventId\":\"$R3-no\",\"caseId\":\"c3\",\"externalRef\":\"$R3\",\"outcome\":\"DECLINE\"}"; expect "拒绝回调" 200
expect_eq "申请变为已拒绝" "$(app_status $A3)" DECLINED
expect_eq "请求记为被拒" "$(status_of $ALICE $R3)" REJECTED
expect_eq "被拒没有佣金" "$("${DB_EXEC[@]}" -c "select count(*) from commissions where \"applicationId\"='$A3'")" 0

echo "# 失败、重试、幂等"
call POST /clients "$B1" "{\"name\":\"Retry Rita\",\"email\":\"rita-$(date +%s)@example.test\"}"; RITA=$(echo "$BODY_OUT" | json "d['id']")
control '{"latencyMinMs":0,"latencyMaxMs":50,"failureRate":0,"failNext":1,"callbackDelayMs":300}'
REQ0=$(provider_requests)
call POST "/clients/$RITA/kyc" "$B1"; K1=$(echo "$BODY_OUT" | json "d['id']")
wait_for "一次 503 之后自动重试成功" 20 '[ "$(status_of $RITA $K1)" = SUCCEEDED ]'
expect_eq "对方共收到 2 次请求" "$(($(provider_requests)-REQ0))" 2
control '{"latencyMinMs":0,"latencyMaxMs":10,"failureRate":1}'
call POST "/clients/$RITA/kyc" "$B1"; expect "对方全挂时发起请求仍立即返回 202" 202; K2=$(echo "$BODY_OUT" | json "d['id']")
wait_for "重试耗尽后标记为失败" 60 '[ "$(status_of $RITA $K2)" = FAILED ]'
call GET "/clients/$RITA/integrations" "$B1"
expect_eq "记录了队列层的尝试次数" "$(echo "$BODY_OUT" | json "[r['attempts'] for r in d if r['id']=='$K2'][0]")" 4
expect_eq "记录了错误原因" "$(echo "$BODY_OUT" | json "'503' in [r['lastError'] for r in d if r['id']=='$K2'][0]")" True
call GET /notifications "$B1"; expect_eq "经纪人收到失败通知" "$(echo "$BODY_OUT" | json "any('发送失败' in n['title'] and 'Retry Rita' in n['title'] for n in d)")" True
control '{"latencyMinMs":0,"latencyMaxMs":50,"failureRate":0,"callbackDelayMs":300}'
call POST "/clients/$RITA/kyc" "$B1"; expect "失败后可以重新发起" 202; K3=$(echo "$BODY_OUT" | json "d['id']")
wait_for "恢复后成功" 20 '[ "$(status_of $RITA $K3)" = SUCCEEDED ]'
call PATCH "/clients/$RITA" "$B1" '{"name":"KYCFAIL Rita"}'
call POST "/clients/$RITA/kyc" "$B1"; K4=$(echo "$BODY_OUT" | json "d['id']")
wait_for "核验不通过记为被拒" 20 '[ "$(status_of $RITA $K4)" = REJECTED ]'
call DELETE "/clients/$RITA" "$B1"
control '{}'

echo "# 阶段 5：租户隔离（HTTP）"
login() { call POST /auth/login "" "{\"email\":\"$1\",\"password\":\"Passw0rd!demo\"}"; echo "$BODY_OUT" | json "d['accessToken']"; }
RIVAL=$(login admin@rival.test); ADMIN=$(login admin@mimic.test); B1=$(login broker1@mimic.test)
call GET /clients "$RIVAL"; expect_eq "对手公司管理员只看到自己的客户" "$(echo "$BODY_OUT" | json "sorted(c['name'] for c in d)")" "['Carol Rival']"
call GET /clients "$ADMIN"; expect_eq "本公司管理员看不到对手客户" "$(echo "$BODY_OUT" | json "any(c['name']=='Carol Rival' for c in d)")" False
call GET /clients "$B1"; ALICE=$(echo "$BODY_OUT" | json "[c['id'] for c in d if c['name']=='Alice Anderson'][0]")
call GET "/clients/$ALICE/applications" "$B1"; AAPP=$(echo "$BODY_OUT" | json "d[0]['id']")
for path in "/clients/$ALICE" "/clients/$ALICE/applications" "/applications/$AAPP" "/applications/$AAPP/history" "/clients/$ALICE/documents" "/clients/$ALICE/notes" "/clients/$ALICE/audit" "/clients/$ALICE/integrations"; do
  call GET "$path" "$RIVAL"; expect "对手管理员访问 ${path%%/$ALICE*}/…${path##*/} → 404" 404
done
call PATCH "/clients/$ALICE" "$RIVAL" '{"name":"Hacked"}'; expect "跨租户改客户 404" 404
call DELETE "/clients/$ALICE" "$RIVAL"; expect "跨租户删客户 404" 404
call POST "/clients/$ALICE/notes" "$RIVAL" '{"body":"x"}'; expect "跨租户写备注 404" 404
call GET /commissions "$RIVAL"; expect_eq "对手看不到本公司佣金" "$(echo "$BODY_OUT" | json "len(d)")" 0
call GET /tasks "$RIVAL"; expect_eq "对手看不到本公司待办" "$(echo "$BODY_OUT" | json "len(d)")" 0
call GET /products "$RIVAL"; PID=$(echo "$BODY_OUT" | json "d[0]['id']")
call PATCH "/products/$PID" "$RIVAL" '{"rateBps":100}'; expect "租户管理员不能改全平台产品目录 403" 403
call POST /clients "$RIVAL" '{"name":"Dup","email":"alice@example.test"}'; expect "另一家公司可以有同邮箱的客户" 201
call DELETE "/clients/$(echo "$BODY_OUT" | json "d['id']")" "$RIVAL"
B3=$(login broker@rival.test); B1ID=$("${DB_EXEC[@]}" -c "select id from users where email='broker1@mimic.test'")
call POST /clients "$RIVAL" "{\"name\":\"X\",\"email\":\"x-$(date +%s)@e.test\",\"brokerId\":\"$B1ID\"}"; expect "不能把客户指派给别家的经纪人 400" 400

echo "# 租户隔离（数据库层，绕过应用代码直接用应用账号）"
asapp() { docker compose exec -T db psql "postgresql://mimic_app:mimic_app@localhost:5432/mimic${2:+?options=-c%20app.tenant_id%3D$2}" -At -c "$1" 2>&1; }
T1=11111111-1111-4111-8111-111111111111; T2=22222222-2222-4222-8222-222222222222
expect_eq "不设租户：什么都读不到" "$(asapp 'select count(*) from clients')" 0
expect_eq "忘写 where 也只看到本租户" "$(asapp 'select count(distinct "tenantId") from clients' $T2)" 1
expect_eq "跨租户 update 影响 0 行" "$(asapp "update clients set name='x' where id='$ALICE'" $T2)" "UPDATE 0"
expect_eq "不能往别的租户插入" "$(asapp "insert into clients (id,\"tenantId\",name,email,\"brokerId\",\"updatedAt\") values ('z','$T1','z','z@z','$B1ID',now())" $T2 | grep -c 'row-level security')" 1
expect_eq "不能挂到别家的客户下（外键检查不受 RLS 约束，靠策略补）" "$(asapp "insert into notes (id,\"clientId\",\"authorId\",body) values ('z','$ALICE','$B1ID','x')" $T2 | grep -c 'row-level security')" 1
expect_eq "应用账号改不了审计记录" "$(asapp "delete from audit_events" $T1 | grep -c 'permission denied')" 1

echo "# 报表"
call GET /reports "$SAM"; expect "客户不能看报表 403" 403
call GET /reports "$B1"; expect_eq "经纪人只看到自己一行" "$(echo "$BODY_OUT" | json "[p['brokerName'] for p in d['performance']]")" "['Brenda Broker']"
expect_eq "漏斗计数 = 可见申请数" "$(echo "$BODY_OUT" | json "sum(f['count'] for f in d['funnel'])")" "$("${DB_EXEC[@]}" -c "select count(*) from applications a join clients c on c.id=a.\"clientId\" join users u on u.id=c.\"brokerId\" where u.email='broker1@mimic.test'")"
call GET /reports "$ADMIN"; expect_eq "管理员看到本公司全部经纪人（不含对手公司）" "$(echo "$BODY_OUT" | json "any(p['brokerName']=='Rob Rival' for p in d['performance'])")" False
call GET /reports "$RIVAL"; expect_eq "对手公司佣金汇总为 0" "$(echo "$BODY_OUT" | json "sum(c['count'] for c in d['commission'])")" 0

echo "# 字段加密"
SINCE=$("${DB_EXEC[@]}" -c "select now() at time zone 'utc'")
call PUT "/clients/$ALICE/tax-number" "$B1" '{"taxNumber":"12ab"}'; expect "格式不对 400" 400
call PUT "/clients/$ALICE/tax-number" "$B1" '{"taxNumber":"123456789"}'; expect "登记税号" 200
call GET "/clients/$ALICE" "$B1"; expect_eq "客户接口不带出税号字段" "$(echo "$BODY_OUT" | json "'taxNumberEnc' in d")" False
expect_eq "库里是密文" "$("${DB_EXEC[@]}" -c "select \"taxNumberEnc\" like 'v1.%' and position('123456789' in \"taxNumberEnc\")=0 from clients where id='$ALICE'")" t
call GET "/clients/$ALICE/tax-number" "$B1"; expect_eq "经纪人解密查看" "$(echo "$BODY_OUT" | json "d['taxNumber']")" 123456789
call GET "/clients/$ALICE/tax-number" "$B2"; expect "其他经纪人 404" 404
call GET "/clients/$ALICE/tax-number" "$RIVAL"; expect "其他公司 404" 404
call GET "/clients/$ALICE/tax-number" "$SAM"; expect "客户角色 403" 403
expect_eq "查看留痕" "$("${DB_EXEC[@]}" -c "select count(*)>0 from audit_events where action='client.reveal_tax_number' and \"clientId\"='$ALICE'")" t
expect_eq "审计里没有明文和密文" "$("${DB_EXEC[@]}" -c "select count(*) from audit_events where at >= '$SINCE' and concat(before::text, after::text, meta::text) ~ '123456789|taxNumberEnc'")" 0

echo "# 数据保留"
"${DB_EXEC[@]}" -c "insert into webhook_events (provider,\"eventId\",\"receivedAt\") values ('t','old-$$',now()-interval '40 days'),('t','new-$$',now())" >/dev/null
call POST /admin/retention "$RIVAL"; expect "租户管理员不能触发 403" 403
call POST /admin/retention "$ADMIN"; expect "平台管理员触发清理" 202
count_old() { "${DB_EXEC[@]}" -c "select count(*) from webhook_events where \"eventId\"='old-$$'"; }
wait_for "过期回调记录被清理" 20 '[ "$(count_old)" = 0 ]'
expect_eq "未过期的保留" "$("${DB_EXEC[@]}" -c "select count(*) from webhook_events where \"eventId\"='new-$$'")" 1

echo
if [ "$fails" -eq 0 ]; then echo "ALL PASSED ($total checks)"; else echo "$fails of $total FAILED"; exit 1; fi
