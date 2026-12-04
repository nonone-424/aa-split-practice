# AA记账 / Table Split — 项目记忆（仓库内汇总版）

> 2026-11-30 由外部项目记忆汇总而成，供所有 agent（ILMUcode / Claude Code / DSH）共用。
> 来源：ChatGPT 项目记忆 PROJECT-MEMORY.md、原始对话备份（94 条消息）、AGENTS.md、DSH 开发日志（2026-11-26 / 11-30）、DSH 项目记忆。

## 1. 产品是什么

多人 **AA 分账网页 + iOS 应用**（品牌名 **Table Split**，开屏字标 AA），马来西亚比赛作品，货币 RM。

流程：付款人拍收据 → AI 识别菜品与价格 → 朋友打开同一链接认领自己吃的菜 → 程序自动分摊共享菜、服务费和 SST → 显示每人应付多少 → 标记已付款。

目标用户：聚餐想 AA 的学生/朋友群体（马来场景，Kopitiam 风格）。

## 2. 比赛背景与要求

- 队伍 2 人：Toto（LIN WANZHOU，a215445@siswa.ukm.edu.my）负责**前端**；队友 GitHub `nonone-424` 负责后端（数据库、AI 识别、计算逻辑、API、部署）。
- 开发期 **12/1–12/7**，12/7 提交，官方截止 **12/8 中午 12:00**；**12/1 前不写作品代码**，提交的 commit 必须落在 12/1–12/7 之间。
- 交付：在线链接、GitHub 仓库、2 分钟演示视频、一句话目标用户 + 真实用户使用证据（2–3 位朋友试用）。进度落后可砍次要功能，但**真实试用与演示视频不可砍**。
- 仓库：https://github.com/nonone-424/aa-split-practice（Private），工作分支 `frontend`，`main` 保持原样。

## 3. 分账规则

- 每人标记自己单独吃的菜；**多人认领同一道菜 → 这几个人平分**。
- **没人认领的菜**：按比赛 PDF 要求——提醒认领、全部认领后才能结算（界面标红）；DOCX 写的是默认全桌平分。**当前按 PDF 实现，最终需 leader 确认**。
- 税（SST）与服务费按每个人消费金额**比例**分摊。
- AI/OCR 只负责读收据；**所有金额由程序计算**，不交给模型。
- 金额计算用**整数分（cent）**：余数按最大小数部分轮转分配，保证分账总和永远等于收据总额（`lib/bill.ts`）。未认领菜品存在时，服务费/SST 只按已认领金额比例分摊，不会摊给别人。
- 手动整单平分（`/new/manual`）走同一套页面，bill 模型有 mode(dishes/equal)。
- 核对页若明细与总价不一致：**静默按比例摊入**（adjustmentMode=proportional），不弹 UI、不拦截 Continue（用户明确要求彻底删除差额提醒功能）。

## 4. 技术栈与目录结构

- Next.js 16.4.6（App Router）、React 19.2.7、TypeScript 5.9.3、Tailwind CSS 4.3、`qrcode`。
- iOS 壳：Capacitor（`ios/App/`），bundle id `com.toto.tablesplit`，team N922ARFAJK；Apple Vision 离线 OCR（SceneDelegate.swift 内本地插件 ReceiptOcr）。
- **注意 AGENTS.md 警告：这不是训练数据里的 Next.js**，API/约定可能不同，写代码前先读 `node_modules/next/dist/docs/`。

| 目录 | 职责 |
|---|---|
| `app/` | 路由与页面。`/` 首页、`/new/review` 核对收据、`/new/payer` 收款信息、`/new/invite` 邀请、`/new/table`（+`/summary`）付款人总览/结算、`/new/manual` 手动平分、`/new/retry` 重拍、`/b/[code]` 加入、`/b/[code]/dishes` 认领、`/b/[code]/share` 个人明细、`/b/[code]/pay`、`/paid` |
| `components/` | Button、BillHeader、ReceiptIllustration、HomeIcons、Splash（开屏）等 |
| `lib/` | `bill.ts` 分账引擎、`receipt-parse.ts` 收据文本解析、`receipt-ocr.ts`、`practice-room.ts`、`bill-history.ts`（含 billMatchesQuery 搜索）、`pending-photo.ts` |
| `ios/` | Capacitor iOS 工程；改完 web 先 `npm run ios:sync` 再 xcodebuild 安装 |
| `e2e/` | `flow.mjs` 回归测试，`npm run e2e` 自动起 dev server 跑完自动关；当前 47 断言左右，见 §8 |

- 数据层：**单机模拟**——账单 localStorage（`tablesplit.bill-K7M4`），身份 sessionStorage（owner 标记）。不同手机之间不同步，分享链接只在同一设备生效；真正多人需要队友的后端。
- 设计规范（Figma 为唯一事实源）：375×812 pt、24px 边距、SF Pro、按钮 48pt、图标 24pt/可点区 44×44、顶部 44px 安全区；色板 `--paper #fffcf5`、`--blue #1843de`、`--ink #111a3c` 等。两条硬规则：**Figma 1:1 还原**、**不画状态栏图标但保留 44px 顶部安全区**。

## 5. 关键实现决策与踩过的坑

- **开屏动画为什么改成单色**：初版用 opacity 渐变整屏换色，采样发现会经过灰蓝中间帧（241→191→129），用户看着像卡顿；后改不透明圆形扩散仍有"两次颜色切换"的闪。最终全程米白单色（与 iOS LaunchScreen 同色），只在结尾淡出 logo。教训：**换色不要用 opacity 渐变（必有中间帧），要么形状扩散要么单色**；若以后用蓝底开场，必须同时把 LaunchScreen 改蓝。SPLASH_MS=1320，节奏参数在 `components/splash.css`。
- **小票识别为什么"取最右一列"当金额**：表格型小票里单价和金额列并存（扬州炒饭 28/29），取"最后一个数字"会拿成单价。规则：行金额一律取**最右数字列**（印刷金额列）；仅当该列合计与印刷总价偏差 >20% 且另有列能对上总价时才换列。列识别先读表头（数量/单价/金额），表头读坏时用"列合计≈总价"反推；金额列被误读成 11111 之类时自动放弃改用匹配总价。数量列只用于菜名 ×N。
- **OCR 表格坑**：Apple Vision 会按列拆文字块（菜名一行、数字另一行），逐行解析会全部丢弃——插件必须返回 boundingBox，前端按 Y 坐标聚类拼行。支持 zh-Hans/zh-Hant，含税（incl./含税）行不重复计。
- **为什么全局禁用长按选中**：手机上长按会弹出系统复制菜单，干扰界面操作。`globals.css` body 加 `user-select:none` + `-webkit-touch-callout:none`，input/textarea/contenteditable 保留可选中；**不要在其他组件里覆盖 user-select**。
- **付款人/成员角色隔离**：同一台手机来回切换曾导致角色混乱。方案：sessionStorage 加 owner 标记（**建房的手机才是付款人**）；成员看 /new/table 只读，summary 重定向到个人明细；认领页的付款人入口仅 owner 可见。
- **素材坑**：别用 Figma 截图裁素材（第五页双杯插画顶部被切），必须找 Figma 上传的原始文件。
- **安全区坑**：隐藏状态栏图标时曾把整块 44px 间距删掉导致顶到边——只隐藏图标不减高度。
- **bfcache/返回问题**：回到前台不重读数据、加入页原生 required 挡自定义提示、禁用按钮外观与可用一样——均已修复；Settle 不可用时显示灰色状态卡而非假按钮。
- **流程精简**（用户多次反馈）：移除付款审核（Flag for review）、差额 banner、View room 按钮、页尾解释段等；已结算账单不再出现在首页 Continue bill。
- **品牌边界**：用户明确"只要开屏动画，其他不改"——曾全局改名 AA 后被要求全部回退回 Table Split（开屏字标保留 AA）。内部包名 `com.toto.tablesplit` 与 `tablesplit.*` 存储键不改，避免旧账单丢失。**改动范围严格限定在请求内，不顺手重构。**

## 6. 部署流程

- 三个分支：`frontend` = 应用代码（iOS/Web 同源）；`backend` = 房间服务 + `netlify.toml`（command=npm run build:web，publish=web/out，**构建时 git fetch origin frontend**）；`main` 仅落地页。
- Netlify 站点 **https://aa-split-practice.netlify.app**（唯一验收地址；aa-split.netlify.app 是旧站点，不要用它判断线上状态）。
- 推 frontend 或 backend 都会触发 Netlify hook 重新打包，**不要手动操作 Netlify**。
- **每次部署约消耗 15 credits**；Netlify 免费额度有限（2026-11-30 当天已用完，次日重置）。
- 浏览器端拍照识别依赖 `/api/receipt`，本地 dev 无后端不可用，需部署环境或手机（Vision OCR）。

## 7. 本地开发

```bash
cd /Users/totolin/Documents/ChatGPT/AA记账/aa-split-practice
npm ci
npm run dev -- --port 3813   # 常用 3813 端口
npm run build && npm run typecheck
npm run e2e                  # 回归测试，改分账/认领/结算后必跑
npm run ios:sync             # web 改动同步进 iOS 壳
```

## 8. 当前已知问题与待办

- **e2e 有 7 条陈旧失败断言**（3 天前的 UI 演进导致，与开屏无关），需要对齐新版 UI 后修复。
- 真正多人需要后端（Supabase/自建 API + 实时同步），目前 localStorage 单机模拟。
- 新增界面未与 Figma 逐像素比对（当时无 token），需拿导出图核对。
- 待 Netlify 额度重置后部署一次，验证 `/api/receipt` 返回 200（ILMU_API_KEY 已配好，线上识别可走 ILMU）。
- 待办：Share bill breakdown 增加一键 Copy bill breakdown（可粘贴微信/WhatsApp）+ 分享失败提示；暂不接微信 API。
- "没人认领的菜"规则需 leader 最终确认（PDF vs DOCX）。
- 比赛要求：2–3 位朋友真实试用 + 2 分钟演示视频，12/7 提交。

## 9. 工作约定

- 每次改动**自动 commit + push 到 GitHub frontend 分支**，无需用户确认；但**不要手动操作 Netlify**（hook 自动部署，部署消耗 credits）。
- 本地 dev 固定 3813 端口；e2e 的 context 需加 `window.__skipSplash` 跳过开屏，否则首次点击被遮罩吞掉。
- 多 agent（ILMUcode / Claude Code / DSH）协作：同一时间只让一个改仓库，避免冲突。

## 10. 术语表

| 术语 | 含义 |
|---|---|
| 房间号 | 建单生成的房间代码（练习房 `K7M4`），朋友凭它/二维码/链接加入同一张账单 |
| 认领 | 成员在认领页勾选自己吃的菜；多人认领同一道菜则平分 |
| 结算 | 付款人确认所有菜都被认领后点 Settle bill，账单锁定并进入各自明细/付款阶段 |
| SST | 马来西亚销售与服务税，按每人消费比例分摊；票据标注 incl.（含税）的不重复加 |
| 总数确认 | 核对收据页核对条目合计与印刷总价（现在只显示一个可编辑的 Total price，不一致静默按比例摊入） |
| owner | sessionStorage 标记，标识建房的付款人手机，控制付款人专属入口 |
