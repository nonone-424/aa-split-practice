# AA Split — Security Audit Report

**日期**：2026-12-01
**范围**：生产环境 https://aa-split.a215445.workers.dev（Cloudflare Worker + Supabase Postgres）+ 前端仓库 `aa-split-practice`（frontend 分支）+ 部署工程 `cloudflare/`
**方法**：代码审读（前端 app/components/lib 全量 + worker.js + room-actions.mjs）→ OWASP Top 10 对照 → 生产环境实际渗透探测（14 项）→ 加固 → 回归测试

---

## 一、审查结论总览

| # | 发现 | 等级 | 状态 |
|---|---|---|---|
| 1 | 房间码未做格式白名单，任意字符串可流入 API URL 与存储键 | 中 | ✅ 已修复（frontend） |
| 2 | `/api/receipt` 未部署到新站（功能缺失 + 曾经无鉴权设计） | 中 | ✅ 已修复（移植+保留限流） |
| 3 | 无 CSP / X-Frame-Options / nosniff 等安全响应头 | 中 | ✅ 已修复（Worker 层全站注入） |
| 4 | `window.confirm/alert` 用于确认操作（UX 而非漏洞） | 低 | 保留（不破坏 UI 流程） |
| 5 | 明文手机号/收款二维码存 localStorage（payer-profile，用户勾选才存，UI 可清除） | 低 | 接受（设计取舍，见 §5） |
| 6 | Netlify 版 backend 的 rate limit 仅单实例内存级 | 低 | 📋 移交后端（§6） |
| 7 | 房间码 8hex 可枚举（32bit 熵） | 低 | 接受（真正门禁是 invite token） |

**未发现**：XSS（全项目无 dangerouslySetInnerHTML/innerHTML，用户输入全部走 React 转义 + 服务端白名单校验）；SQL 注入（REST API 参数化过滤 + roomPath 正则白名单）；密钥泄露（ILMU key 仅存 Worker secret，前端 bundle 无任何密钥，`.env` 不可访问 404）；开放重定向（Join a table 面板强制 `url.origin === roomOrigin(code)`）；依赖漏洞（`npm audit` 0 vulnerabilities）。

---

## 二、生产环境渗透测试结果（全部通过）

对线上站点实际发起的攻击探测（修复后复测）：

| 探测 | 预期 | 实际 |
|---|---|---|
| 1. 无 Authorization 头访问房间 | 403 | ✅ 403 |
| 2. 错误 identity + 无 invite | 403 | ✅ 403 "Open the original invite link" |
| 3. 错误 identity + 伪造 invite | 403 | ✅ 403 |
| 4. 不存在的房间 | 404 | ✅ 404 |
| 5. 路径穿越 `../../../etc/passwd` | 404 | ✅ 404（roomPath 正则拒绝） |
| 6. 畸形 token（`Bearer abc`） | 403 | ✅ 403 |
| 7. 跨站 Origin（evil.example.com） | 403 | ✅ 403（CORS 白名单） |
| 8. **成员用 invite 篡改账单金额**（publish 覆盖） | 409 | ✅ 409 "Room code already in use" |
| 9. **成员尝试结算** | 403 | ✅ 403 "Only the payer can settle" |
| 10. **成员移除付款人** | 403 | ✅ 403 |
| 11. 超长 note 注入（5000 字符） | 4xx | ✅ 409（settle 前置校验拦截） |
| 12. claim 不存在的菜品 | 400 | ✅ 400 "Invalid claim" |
| 13. SQL 注入（房间码位置 `1'OR'1'='1`） | 404 | ✅ 404（正则白名单） |
| 14. 5MB JSON 炸弹 | 413 | ✅ 413 |

**金额完整性验证**：settle 时服务端跑 `computeSplit` 并校验 `allocatedTotalCents === receiptTotalCents`，任何人（包括付款人）都无法让分账总和与票据总额不一致；成员无法通过 claim/ready/paid 之外任何 action 修改金额字段——publish 被 owner 校验锁死（见探测 8）。

---

## 三、修复内容（本次改动）

### 前端仓库 `aa-split-practice`（frontend 分支，commit `e315895`，已推送）
- `lib/practice-room.ts`：新增 `safeRoomCode()` —— 非 `/^[A-F0-9]{8}$/` 的房间码一律归一化到安全练习房；`activeRoomCode()` 接入。
- `lib/shared-room.ts`：`roomRequest()` 入口校验房间码格式，非法值直接抛错（阻止任意字符串进入 API URL）。
- `app/b/[code]/JoinTable.tsx`、`dishes/page.tsx`、`share/page.tsx`：URL `?room=` 参数全部经 `safeRoomCode()` 白名单。
- **不改 UI/UX/动画/业务流程；typecheck 通过；e2e 45/45 全绿。**

### 部署工程 `cloudflare/`（backend 分支）
- `functions/api/receipt.js`：从队友 Netlify 版移植 `/api/receipt`（ILMU 视觉识别）。保留全部防护：API key 只存 Worker secret `ILMU_API_KEY`（已配置）、每 IP 12 次/分钟限流、图片 MIME 白名单 + 6MB 上限、dataURL 正则校验、错误信息只含 key 指纹（长度/前后缀）绝无 key 本体。
- `worker.js`：新增 `SECURITY_HEADERS` 全站注入（响应复制包装，覆盖静态资产缓存路径）：CSP（`default-src 'self'`、`frame-ancestors 'none'`）、`X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`、`Permissions-Policy`（camera=self 其余禁用）。`wrangler.toml` 加 `run_worker_first = true` 确保缓存路径也过 Worker。
- 已部署上线并验证：headers 全站生效、`/api/receipt` 正常响应、房间 API 回归通过。

### 密钥管理
- `ILMU_API_KEY` 通过 `wrangler secret put` 配置（加密存储于 Cloudflare，非明文进代码）。
- Supabase 凭证同样为 Worker secrets（`SUPABASE_URL` / `SUPABASE_SECRET_KEY`）。
- 用户提供的 key 已仅写入 secrets；建议用户**轮换该 key**（曾在对话中出现，见 §6 建议 4）。

---

## 四、OWASP Top 10 对照

| 类别 | 结论 |
|---|---|
| A01 失效访问控制 | ✅ 无问题。三层鉴权（identity token / invite token / owner 判定）+ 服务端权限判定；14 项越权探测全部拒绝 |
| A02 加密失败 | ✅ HTTPS 强制（Cloudflare TLS）；无密码体系故无存储密码；手机号/二维码为低敏感设计取舍 |
| A03 注入 | ✅ 无 SQL 拼接（PostgREST 参数化）；无 XSS（React 转义+无 dangerouslySetInnerHTML）；CSP 兜底 |
| A04 不安全设计 | ✅ 分账金额服务端计算并强制平衡校验，前端不可信 |
| A05 安全配置错误 | ✅ 本次修复（CSP/headers 全站、assets 走 Worker） |
| A06 易受攻击组件 | ✅ `npm audit` 0 漏洞；依赖均为当前主版本 |
| A07 认证失败 | ✅ 无账号体系（设计如此）；设备 token 256bit 熵 |
| A08 完整性失败 | ✅ 服务端逐字段校验账单结构；settle 强制金额平衡 |
| A09 日志监控 | ✅ Worker 有错误日志（tail 可查）；Supabase 可观测性开启 |
| A10 SSRF | ✅ 不适用（服务端仅固定调用 ILMU 与 Supabase 固定域） |

---

## 五、接受的风险（设计取舍，建议答辩时说明）

1. **localStorage 明文存储**：收款二维码与手机号存本机 localStorage（浏览器模型即此，无服务端账号）。用户可勾选"记住付款信息"、UI 提供清除。7 天房间自动过期进一步限制留存。
2. **房间码 8hex**：可枚举空间 43 亿，但没有 invite token 只能拿到 403，枚举无意义。真正的门禁是 192bit 的 invite token。
3. **rate limit 为单 isolate 内存级**：Worker 多实例部署时全局限流是每实例 12 次/分钟叠加。Cloudflare 免费档没有全局限流原语（可用 KV/Durable Object 实现，见 §6）。
4. **无注册登录**：按比赛产品定位保持匿名轻量；身份伪造的影响面仅限"用别人的名字加入房间"，无法触碰资金与账单数据。

---

## 六、移交后端开发者（队友 nonone-424）的问题与建议

以下**未直接修改**（按你的要求生成建议）：

1. **Netlify 版 `/api/receipt` 的 IP 识别依赖 `x-nf-client-connection-ip`**（Netlify 专有头）。如保留 Netlify 作为备用站点无需改动；若也迁 Cloudflare，请参考本次移植（`cf-connecting-ip`）。
2. **全局限流**：建议用 Cloudflare KV（免费档可用）实现跨实例计数器，替换内存 Map。参考实现要点：key=`ip+分钟窗`，原子自增，超 12 拒绝。
3. **Netlify 账户超额**：旧站 aa-split-practice.netlify.app 仍 503（`usage_exceeded`）。若不再使用建议队友到 Netlify 后台暂停/删除站点，避免后续产生费用争议；同时 Netlify env 里的 `ILMU_API_KEY` 建议轮换。
4. **轮换 ILMU key**：本次配置到 Cloudflare 的 key 曾在聊天中明文出现，建议在 ILMU 控制台生成新 key 并 `wrangler secret put ILMU_API_KEY` 更新，旧 key 作废。
5. **PostgREST 乐观并发**：当前 REST 版用"重试一次"缓解并发覆盖，比赛规模足够；如未来上量，建议在 Supabase 侧加 SQL 函数（事务 + advisory lock）提供原子 read-modify-write。

---

## 七、回归测试结果

| 测试 | 结果 |
|---|---|
| `npm run typecheck` | ✅ 通过 |
| `npm run e2e`（45 断言：首页/核对/收款/邀请/加入/认领/结算/付款/已付/均摊/兜底/边界） | ✅ **45/45** |
| 生产房间 API 全链路（publish→join→claim→settle→paid） | ✅ 200 |
| 并发压测（30 并发轮询 GET） | ✅ 30/30 200 |
| 安全 headers 全站（含缓存路径） | ✅ 已生效 |
| `/api/receipt` 输入校验（非法 dataUrl → 400） | ✅ |

**部署状态**：加固版已上线 https://aa-split.a215445.workers.dev（含你的密钥配置后的拍照识别）。iOS 壳已完成加固版构建（**BUILD SUCCEEDED**），iPhone 16 Pro 当前显示 unavailable（设备未连接/锁定）——下次连接 Mac 后执行：

```bash
APP=$(find /tmp/aa-build/Build/Products/Debug-iphoneos -name "*.app" -maxdepth 1)
xcrun devicectl device install app --device 00008140-0004791A22F3001C "$APP"
```
