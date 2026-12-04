#!/usr/bin/env node
/**
 * End-to-end regression test for Table Split.
 *
 *   npm run e2e
 *
 * Starts the dev server on port 3813 when nothing is listening there, drives the
 * whole flow in a phone-sized Chrome window, and prints a pass/fail summary.
 * Screenshots land in e2e/screenshots/ and are ignored by git.
 *
 * The script uses the Chrome already installed on the machine. If Chrome is
 * missing, run `npx playwright install chromium` once and it falls back to the
 * bundled browser.
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.E2E_BASE ?? "http://localhost:3813";
const PORT = new URL(BASE).port || "3000";
const SHOTS = path.join(ROOT, "e2e", "screenshots");
let roomCode;
const ROOM = "K7M4";

fs.mkdirSync(SHOTS, { recursive: true });

const receiptPath = path.join(os.tmpdir(), "table-split-receipt.png");
fs.writeFileSync(
  receiptPath,
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
);

async function serverIsUp() {
  try {
    const response = await fetch(BASE, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}

async function ensureServer() {
  if (await serverIsUp()) return null;
  console.log(`· starting dev server on ${BASE}`);
  // detached so the whole npx -> next dev tree can be stopped in one go
  const child = spawn("npx", ["next", "dev", "--port", PORT], {
    cwd: ROOT,
    stdio: "ignore",
    detached: true,
  });
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    if (await serverIsUp()) return child;
  }
  child.kill();
  throw new Error(`Dev server did not start on ${BASE}`);
}

async function launchBrowser() {
  try {
    return await chromium.launch({ channel: "chrome" });
  } catch {
    console.log("· system Chrome not available, using the Playwright browser");
    return chromium.launch();
  }
}

const results = [];
const consoleErrors = [];
let page;

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

async function step(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`✓ ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: String(error) });
    console.log(`✗ ${name}\n   ${String(error).split("\n")[0]}`);
    try {
      await page.screenshot({ path: path.join(SHOTS, `fail-${results.length}.png`), fullPage: true });
    } catch {
      // A screenshot is best effort.
    }
  }
}

const body = () => page.locator("body").innerText();
const shot = name => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
const clickButton = async name => {
  await page.getByRole("button", { name }).first().click();
  await page.waitForTimeout(350);
};

const server = await ensureServer().catch(error => {
  console.error(error.message);
  process.exit(1);
});
process.on("SIGINT", () => { stopServer(); process.exit(130); });
const browser = await launchBrowser();
const context = await browser.newContext({
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  permissions: ["clipboard-read", "clipboard-write"],
});
// Skip the cold-start splash so it never swallows a first tap.
await context.addInitScript(() => { window.__skipSplash = true; });

// Mock the room API: the dev server has no /api/routes, and the regression
// suite must not depend on the live Netlify backend. The mock applies the same
// naive mutations locally so publish → join → claim → settle → paid all work.
const roomState = new Map();
const hex = (n, ch) => ch.repeat(n);
await context.route("**/api/rooms/**", async route => {
  const request = route.request();
  const url = new URL(request.url());
  const parts = url.pathname.split("/"); // ["", "api", "rooms", code, action?]
  const code = parts[3];
  const action = parts[4];
  const identity = (request.headers()["authorization"] || "").replace("Bearer ", "");
  if (request.method() === "POST" && action === "publish") {
    const { bill } = request.postDataJSON();
    // The live backend derives the payer's member id from the owner token; the
    // local bill may not have one yet, so give the payer a member row here.
    if (!bill.members.some(entry => entry.id === bill.payer.memberId)) {
      const payerMember = { id: "member-payer", name: bill.payer.name, colour: "#2948B8", paid: false, claims: [] };
      bill.members = bill.members.filter(entry => entry.name !== bill.payer.name || entry.id === "member-payer");
      bill.members.unshift(payerMember);
      bill.payer.memberId = "member-payer";
    }
    const room = { bill, invite: hex(48, "d"), revision: 1, owner: identity };
    roomState.set(code, room);
    return route.fulfill({ json: { bill, invite: room.invite, revision: 1 } });
  }
  const room = roomState.get(code);
  if (!room) return route.fulfill({ status: 404, json: { error: "Room expired or unavailable" } });
  const data = request.method() === "POST" ? request.postDataJSON() : {};
  const bill = room.bill;
  if (request.method() === "GET") return route.fulfill({ json: { bill, revision: room.revision } });
  const who = identity === room.owner ? bill.payer.memberId : "member-" + identity.slice(0, 16);
  let me = bill.members.find(entry => entry.id === who);
  if (action === "join" && !me) {
    me = { id: who, name: data.name, colour: data.colour, paid: false, claims: [] };
    bill.members.push(me);
  }
  if (action === "claim" && me) me.claims = data.selected ? [...new Set([...me.claims, data.itemId])] : me.claims.filter(id => id !== data.itemId);
  if (action === "ready" && me) me.ready = data.ready;
  if (action === "paid" && me) me.paid = data.paid;
  if (action === "settle") bill.settled = true;
  room.revision += 1;
  return route.fulfill({ json: { bill, memberId: me?.id ?? who, revision: room.revision } });
});
page = await context.newPage();
page.on("pageerror", error => consoleErrors.push(`pageerror: ${error}`));
page.on("console", message => {
  if (message.type() === "error") consoleErrors.push(message.text());
});

await page.goto(`${BASE}/`);
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: "networkidle" });

/* ---------- 01 home ---------- */
await step("01 首页：三个入口都在", async () => {
  const text = await body();
  expect(text.includes("Split the"), "标题缺失");
  expect(text.includes("Scan receipt"), "缺少 Scan receipt");
  expect(text.includes("Upload a photo"), "缺少 Upload a photo");
  expect(text.includes("Enter manually"), "缺少 Enter manually");
});

await step("01 首页：常见手机尺寸下无需滚动即可访问全部入口", async () => {
  for (const viewport of [{width:375,height:812},{width:402,height:874},{width:360,height:640}]) {
    await page.setViewportSize(viewport);
    const join = await page.getByRole("button", {name:"Join a table",exact:true}).boundingBox();
    expect(join && join.y + join.height <= viewport.height, `加入入口超出 ${viewport.width}×${viewport.height}`);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight), "首页出现纵向滚动");
  }
  await page.setViewportSize({width:375,height:812});
});

await step("01 首页：加入账单弹出独立面板", async () => {
  const trigger = page.getByRole("button", { name: "Join a table", exact: true });
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "Join a table" });
  await panel.waitFor({ state: "visible" });
  const input = panel.getByLabel("Invitation link");
  const submit = panel.getByRole("button", { name: "Join table", exact: true });
  expect(await submit.isDisabled(), "空链接不应允许加入");
  const bounds = await submit.boundingBox();
  expect(bounds, "加入按钮没有渲染");
  await input.fill("not-an-invitation");
  await submit.click();
  await panel.getByRole("alert").waitFor({ state: "visible" });
  await shot("01-join-panel");
  await panel.getByRole("button", { name: "Close join table" }).click();
  await panel.waitFor({ state: "hidden" });
  expect(await trigger.evaluate(el => document.activeElement === el), "关闭面板后未恢复入口焦点");
});

await step("01 首页：弹簧动画尊重系统减少动态效果设置", async () => {
  const trigger = page.getByRole("button", { name: "Join a table", exact: true });
  const panel = page.getByRole("dialog", { name: "Join a table" });
  await page.emulateMedia({reducedMotion:"no-preference"});
  await trigger.click();
  await panel.waitFor();
  expect(await panel.evaluate(el=>getComputedStyle(el).animationName)==="spring-sheet","弹层没有弹簧动画");
  await panel.getByRole("button",{name:"Close join table"}).click();
  await page.emulateMedia({reducedMotion:"reduce"});
  await trigger.click();
  await panel.waitFor();
  expect(await panel.evaluate(el=>getComputedStyle(el).animationName)==="none","减少动态效果时仍播放动画");
  await panel.getByRole("button",{name:"Close join table"}).click();
  await page.emulateMedia({reducedMotion:"no-preference"});
});

await step("01 首页：选图后出现读取入口", async () => {
  await page.locator('input[type="file"]').first().setInputFiles(receiptPath);
  await page.waitForTimeout(500);
  const text = await body();
  expect(text.includes("Read this receipt"), "选图后没有出现读取入口");
  expect(text.includes("reading the lines next") || text.includes("needs the iPhone app"), "缺少扫描状态说明");
  await shot("01-home-photo");
});

await step("01 首页：错误文件被拒绝", async () => {
  const notImage = path.join(os.tmpdir(), "table-split-not-image.txt");
  fs.writeFileSync(notImage, "hello");
  await page.locator('input[type="file"]').nth(1).setInputFiles(notImage);
  await page.waitForTimeout(400);
  expect(/Choose a receipt image|empty/.test(await body()), "非图片文件没有被拒绝");
});

/* ---------- 02 review ---------- */
await step("02 核对：显示 Service charge / SST / Total price", async () => {
  await page.goto(`${BASE}/new/review`, { waitUntil: "networkidle" });
  const text = await body();
  expect(text.includes("Service charge"), "缺少 Service charge");
  expect(text.includes("SST"), "缺少 SST");
  expect(text.includes("Total price"), "缺少 Total price");
  expect(!/difference/i.test(text), "不应再出现差额提示");
  expect(!/Unscanned/i.test(text), "不该出现补偿行");
  expect(await page.getByRole("button", { name: "Continue" }).isEnabled(), "Continue 应该始终可点");
  await shot("02-review");
});

await step("02 核对：新增漏扫项后金额对齐", async () => {
  await page.locator(".review-add").click();
  await page.waitForTimeout(300);
  await page.locator(".receipt-editor label:nth-of-type(1) input").fill("Iced tea");
  await page.locator(".receipt-editor label:nth-of-type(2) input").fill("4.00");
  await page.locator(".receipt-editor .button--primary").click();
  await page.waitForTimeout(400);
  const text = await body();
  expect(text.includes("Iced tea"), "新项目没出现在列表里");
  // The page no longer shows a totals banner; the Total price input carries the authoritative figure.
  const total = await page.locator(".review-charges label:nth-of-type(3) input").inputValue();
  expect(total === "41.76", `Total price 没有保持票面总额：${total}`);
});

await step("02 核对：非法价格被拒绝", async () => {
  await page.locator(".review-add").click();
  await page.waitForTimeout(250);
  await page.locator(".receipt-editor label:nth-of-type(1) input").fill("Teh tarik");
  await page.locator(".receipt-editor label:nth-of-type(2) input").fill("abc");
  await page.locator(".receipt-editor .button--primary").click();
  await page.waitForTimeout(300);
  expect((await body()).includes("valid price"), "非法价格没有被拦截");
  await page.locator(".receipt-editor .button--text").click();
  await page.waitForTimeout(250);
});

await step("02 核对：补回漏项后 Continue 进入收款信息", async () => {
  await clickButton("Continue");
  await page.waitForTimeout(400);
  expect(page.url().includes("/new/payer"), "没有进入收款信息页");
  const bill = await page.evaluate(() => JSON.parse(localStorage.getItem("tablesplit.bill-" + sessionStorage.getItem("tablesplit.active-room")) || "null"));
  expect(bill, "账单没有写入 localStorage");
  expect(bill.items.length === 4, `菜品数量不对：${bill.items?.length}`);
  expect(bill.receiptTotalCents === 4176, "总额不对");
});

/* ---------- 03 payer ---------- */
await step("03 收款：手机号格式校验", async () => {
  await page.locator('input[autocomplete="name"]').fill("Kai");
  await page.locator('input[autocomplete="tel"]').fill("abc");
  await clickButton("Create room");
  expect((await body()).includes("valid phone number"), "非法手机号没有被拦截");
  expect(page.url().includes("/new/payer"), "校验失败不应跳转");
});

await step("03 收款：上传收款码并创建房间", async () => {
  await page.locator('input[autocomplete="tel"]').fill("010 223 0188");
  await page.locator('.payer-qr input[type="file"]').setInputFiles(receiptPath);
  await page.waitForTimeout(400);
  await clickButton("Create room");
  await page.waitForTimeout(600);
  expect(page.url().includes("/new/invite"), "没有进入邀请页");
  const bill = await page.evaluate(() => JSON.parse(localStorage.getItem("tablesplit.bill-" + sessionStorage.getItem("tablesplit.active-room"))));
  expect(bill.payer.name === "Kai", "付款人姓名没保存");
  expect(bill.payer.qrDataUrl.startsWith("data:image"), "收款码没有转成 dataURL");
  await shot("03-invite");
});

/* ---------- 04 invite ---------- */
await step("04 邀请：房间号和二维码都在", async () => {
  const text = await body();
  roomCode = await page.locator(".invitation-code").innerText();
  expect(text.includes(roomCode), "房间号缺失");
  expect((await page.locator(".invitation-qr img").count()) === 1, "二维码没渲染");
});

await step("04 邀请：付款人入桌并认领", async () => {
  await page.getByRole("button", { name: /My share of the bill/ }).click();
  await page.waitForTimeout(800);
  expect(page.url().includes(`/b/${ROOM}/dishes`), `没有进入认领页：${page.url()}`);
});

/* ---------- 06 dishes ---------- */
await step("06 认领：初始 0/4，显示等待付款人", async () => {
  const text = await body();
  expect(text.includes("0 of 4 claimed"), "初始进度不对");
  expect(text.includes("Finish picking"), "缺少认领完成提示");
  expect(text.includes("4 dishes still need an owner"), "没有提示还差几道菜");
});

await step("06 认领：勾选后进度和金额变化", async () => {
  await page.locator(".claim-item").nth(0).click();
  await page.waitForTimeout(300);
  let text = await body();
  expect(text.includes("1 of 4 claimed"), "勾选后进度没更新");
  expect(text.includes("RM 36.00"), "认领页总额没显示");
  await page.locator(".claim-item").nth(0).click();
  await page.waitForTimeout(300);
  text = await body();
  expect(text.includes("0 of 4 claimed"), "取消勾选后没恢复");
});

await step("06 认领：全部认领后提示可以结算", async () => {
  for (const index of [0, 1, 2, 3]) {
    await page.locator(".claim-item").nth(index).click();
    await page.waitForTimeout(150);
  }
  const text = await body();
  expect(text.includes("4 of 4 claimed"), "没有全部认领");
  expect(text.includes("All dishes are claimed"), "全部认领后没有提示可以结算");
  expect((await page.getByRole("link", { name: /settle the table/i }).count()) === 1, "缺少付款人入口");
  await shot("06-dishes-all-claimed");
});

await step("07 表格：成员身份看不到结算按钮", async () => {
  await page.goto(`${BASE}/new/table`, { waitUntil: "networkidle" });
  const ownerShown = await page.getByRole("button", { name: "Settle bill" }).count();
  expect(ownerShown === 1, "这台手机就是付款人，应该能结算");
  await page.evaluate(() => { const key = "tablesplit.owner-" + sessionStorage.getItem("tablesplit.active-room"); sessionStorage.removeItem(key); localStorage.removeItem(key); });
  await page.reload({ waitUntil: "networkidle" });
  const text = await body();
  expect(text.includes("Read-only"), "成员视角应该只读");
  expect((await page.getByRole("button", { name: "Settle bill" }).count()) === 0, "成员不该有结算按钮");
  await page.evaluate(() => sessionStorage.setItem("tablesplit.owner-" + sessionStorage.getItem("tablesplit.active-room"), "1"));
});

/* ---------- 07 table ---------- */
await step("07 表格：全部认领后可结算", async () => {
  await page.goto(`${BASE}/new/table`, { waitUntil: "networkidle" });
  const text = await body();
  expect(text.includes("Kai’s table") || text.includes("Kai's table"), "标题不对");
  expect(text.includes("All dishes claimed"), "缺少全部认领提示");
  expect(!(await page.getByRole("button", { name: "Settle bill" }).isDisabled()), "全部认领后 Settle 应该可用");
  expect(await page.getByRole("button",{name:"Invite friends",exact:true}).count()===0,"房间进度页存在重复邀请按钮");
  expect(await page.getByRole("link",{name:"Back to the invitation"}).count()===1,"缺少返回邀请的箭头");
  await shot("07-table-ready");
});

/* ---------- 05 join ---------- */
await step("05 加入：空名字被拦截", async () => {
  // A friend opens the link (same practice phone, no member identity yet).
  await page.evaluate(() => {
    const code = sessionStorage.getItem("tablesplit.active-room");
    // The room API derives identity from the bearer token, so a joining friend
    // needs a different token than the owner's browser.
    localStorage.setItem("tablesplit.shared." + code + ".identity", "f".repeat(48));
    const key = "tablesplit.me-" + code; sessionStorage.removeItem(key); localStorage.removeItem(key);
  });
  await page.goto(`${BASE}/b/${ROOM}?room=${roomCode}`, { waitUntil: "networkidle" });
  await clickButton("Join table");
  expect((await body()).includes("Enter your name"), "空名字没有被拦截");
});

await step("05 加入：新成员入桌并分流到认领页", async () => {
  await page.locator(".join-name input").fill("Aina");
  await page.locator(".join-colour input").nth(1).check();
  await clickButton("Join table");
  await page.waitForTimeout(800);
  expect(page.url().includes(`/b/${ROOM}/dishes`), `成员没有进入认领页：${page.url()}`);
  const bill = await page.evaluate(() => JSON.parse(localStorage.getItem("tablesplit.bill-" + sessionStorage.getItem("tablesplit.active-room"))));
  expect(bill.members.length === 2, `成员数不对：${bill.members.length}`);
});

await step("05 加入：再打开链接显示已在桌上", async () => {
  await page.goto(`${BASE}/b/${ROOM}?room=${roomCode}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const text = await body();
  expect(text.includes("You are already at this table"), "没有识别出已经加入");
  await page.getByRole("button", { name: "Pick my dishes" }).click();
  await page.waitForTimeout(600);
  expect(page.url().includes(`/b/${ROOM}/dishes`), "回头客没有进入认领页");
  const bill = await page.evaluate(() => JSON.parse(localStorage.getItem("tablesplit.bill-" + sessionStorage.getItem("tablesplit.active-room"))));
  expect(bill.members.length === 2, `重复加入后成员数：${bill.members.length}`);
});

await step("06 认领：两人共吃一道菜会平分", async () => {
  await page.goto(`${BASE}/b/${ROOM}/dishes?room=${roomCode}`, { waitUntil: "networkidle" });
  await page.locator(".claim-item").nth(2).click();
  await page.waitForTimeout(300);
  expect((await body()).includes("You + Kai"), "共享菜没有显示两个人");
  await page.locator(".claim-item").nth(1).click();
  await page.waitForTimeout(200);
  await page.locator(".claim-item").nth(3).click();
  await page.waitForTimeout(300);
  await shot("06-shared-dish");
});

await step("结算前不能付款，访问付款记录不会标为已付", async () => {
  for (const path of ["pay", "paid"]) {
    await page.goto(`${BASE}/b/${ROOM}/${path}?room=${roomCode}`, { waitUntil: "networkidle" });
    expect(!(await page.getByRole("button", { name: "I’ve transferred" }).count()), "提前显示付款按钮");
  }
  const paid = await page.evaluate(() => JSON.parse(localStorage.getItem("tablesplit.bill-" + sessionStorage.getItem("tablesplit.active-room"))).members.some(m => m.paid));
  expect(!paid, "打开付款记录改动了付款状态");
  await page.goto(`${BASE}/new/table`, { waitUntil: "networkidle" });
});

await step("07 表格：结算后进入汇总", async () => {
  await page.getByRole("button", { name: "Settle bill" }).click();
  await page.getByRole("button", { name: "Confirm and settle" }).click();
  await page.waitForTimeout(800);
  expect(page.url().includes("/new/table/summary"), "没有进入结算汇总");
  const bill = await page.evaluate(() => JSON.parse(localStorage.getItem("tablesplit.bill-" + sessionStorage.getItem("tablesplit.active-room"))));
  expect(bill.settled === true, "settled 没写进账单");
});

await step("08H 汇总：金额和角色正确", async () => {
  const text = await body();
  expect(text.includes("Bill summary"), "标题不对");
  expect(text.includes("RM 41.76"), "总额不对");
  expect(text.includes("You paid"), "缺少付款人角色");
  await shot("08H-summary");
});

/* ---------- 08 share ---------- */
await step("08 个人结算：明细金额自洽", async () => {
  await page.goto(`${BASE}/b/${ROOM}/share?room=${roomCode}`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.body.innerText.includes("You owe"), null, { timeout: 8000 });
  const text = await body();
  expect(text.includes("You owe Kai"), "缺少应付对象");
  expect(text.includes("Your breakdown"), "缺少明细标题");
  expect(text.includes("1/2 share"), "共享菜没有按半份显示");

  const rows = await page.locator(".share-lines li").allInnerTexts();
  const amount = row => Number(row.match(/(\d+\.\d{2})/)[1]);
  const items = rows.filter(row => !/Service charge|SST/.test(row)).map(amount);
  const service = amount(rows.find(row => row.includes("Service charge")));
  const sst = amount(rows.find(row => row.includes("SST")));
  const subtotal = items.reduce((sum, value) => sum + value, 0);
  const banner = amount(await page.locator(".share-banner-amount").innerText());
  expect(service === Math.round(subtotal * 10) / 100, `服务费不是 10%：${service} vs ${subtotal}`);
  expect(sst === Math.round(subtotal * 6) / 100, `SST 不是 6%：${sst} vs ${subtotal}`);
  expect(Math.abs(banner - (subtotal + service + sst)) < 0.005, `总额对不上：${banner}`);
  await shot("08-share");
});

await step("08 个人结算：明细可折叠", async () => {
  await page.locator(".share-toggle").click();
  await page.waitForTimeout(300);
  expect((await body()).includes("Items and fees"), "折叠后没有汇总条");
  await page.locator(".share-toggle").click();
  await page.waitForTimeout(300);
  expect((await body()).includes("Service charge"), "展开后明细没回来");
});

/* ---------- 09 pay ---------- */
await step("09 付款：进入付款页并复制金额", async () => {
  await page.getByRole("button", { name: /^Pay Kai/ }).click();
  await page.waitForTimeout(600);
  expect(page.url().includes(`/b/${ROOM}/pay`), "没有进入付款页");
  const text = await body();
  expect(text.includes("Amount to transfer"), "缺少金额说明");
  expect(text.includes("010 223 0188"), "电话号码没带到付款页");
  await page.getByRole("button", { name: "Copy amount" }).click();
  await page.waitForTimeout(300);
  expect((await body()).includes("Copied"), "复制金额没有反馈");
  await shot("09-pay");
});

await step("09 付款：确认已付后进入 PAID 页", async () => {
  await clickButton("I’ve transferred");
  await page.waitForTimeout(700);
  expect(page.url().includes(`/b/${ROOM}/paid`), "没有进入已付页");
  const text = await body();
  expect(text.includes("PAID"), "缺少 PAID 印章");
  expect(text.includes("Aina → Kai"), "缺少付款双方");
  const bill = await page.evaluate(() => JSON.parse(localStorage.getItem("tablesplit.bill-" + sessionStorage.getItem("tablesplit.active-room"))));
  expect(bill.members.find(member => member.name === "Aina").paid === true, "已付状态没写进账单");
  await shot("12-paid");
});

await step("12 已付：可以撤销回付款页", async () => {
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: /Not paid yet/ }).click();
  await page.waitForTimeout(700);
  expect(page.url().includes(`/b/${ROOM}/pay`), "撤销没有回到付款页");
  const bill = await page.evaluate(() => JSON.parse(localStorage.getItem("tablesplit.bill-" + sessionStorage.getItem("tablesplit.active-room"))));
  expect(bill.members.find(member => member.name === "Aina").paid === false, "撤销没有清除已付状态");
});

await step("08H 汇总：显示成员已付状态", async () => {
  // The room is now shared, so a local bill edit would be overwritten by the
  // next poll — mark paid through the room API instead, as Aina's device.
  await page.evaluate(async () => {
    const code = sessionStorage.getItem("tablesplit.active-room");
    const invite = localStorage.getItem("tablesplit.shared." + code);
    const own = localStorage.getItem("tablesplit.shared." + code + ".identity");
    await fetch(`/api/rooms/${code}/paid`, {
      method: "POST",
      headers: { Authorization: "Bearer " + "f".repeat(48), "X-Invite": invite, "Content-Type": "application/json" },
      body: JSON.stringify({ paid: true }),
    });
    localStorage.setItem("tablesplit.shared." + code + ".identity", own);
  });
  await page.goto(`${BASE}/new/table/summary`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  expect((await body()).includes("Transfer reported"), "汇总里没有已付标记");
});

await step("08H 汇总：账单弹层和房间返回不产生循环", async () => {
  expect(await page.getByRole("button",{name:/Flag for review|Resolve review/}).count()===0,"不应显示审核按钮");
  await page.getByRole("button",{name:"View saved bill"}).click();
  const panel=page.getByRole("dialog",{name:"Saved bill"});
  await panel.waitFor();
  expect(await panel.getByText("Everyone’s share").isVisible(),"缺少账单明细");
  expect(await panel.getByRole("button",{name:/Manage transfers|Back to home/}).count()===0,"账单弹层内存在重复入口");
  await panel.getByRole("button",{name:"Close saved bill"}).click();
  await panel.waitFor({state:"hidden"});
  expect(page.url().includes("/new/table/summary"),"关闭后未保留汇总页");
  expect(await page.getByRole("button",{name:"View room"}).count()===0,"汇总页不应再有 View room 按钮");
  expect(await page.getByRole("link",{name:"Back to home"}).count()>=1,"缺少返回首页出口");
});

/* ---------- 11 manual equal split ---------- */
await step("11 手动账单：校验空值和非法金额", async () => {
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto(`${BASE}/new/manual`, { waitUntil: "networkidle" });
  const text = await body();
  expect(text.includes("Enter a bill"), "标题不对");
  expect(!text.includes("Equal split"), "手动账单页仍显示均摊卡片");
  await page.locator('input[inputmode="decimal"]').fill("abc");
  await clickButton("Continue");
  expect((await body()).includes("Enter the bill total"), "非法金额没有被拦截");
});

await step("11 手动账单：创建均摊账单", async () => {
  await page.locator('input[type="text"]').fill("Grab ride");
  await page.locator('input[inputmode="decimal"]').fill("24.00");
  await clickButton("Continue");
  await page.waitForTimeout(700);
  expect(page.url().includes("/new/payer"), "没有进入收款信息");
  const bill = await page.evaluate(() => JSON.parse(localStorage.getItem("tablesplit.bill-" + sessionStorage.getItem("tablesplit.active-room"))));
  expect(bill.mode === "equal", "没有写成均摊模式");
  expect(bill.receiptTotalCents === 2400, "总额不对");
  expect(bill.title === "Grab ride", "描述没保存");
});

await step("11 手动账单：付款人返回按钮回到首页", async () => {
  expect((await page.locator(".bill-back").getAttribute("href")) === "/new/manual", "返回链接不对");
});

await step("11 手动账单：付款人建桌并邀请", async () => {
  await page.locator('input[autocomplete="name"]').fill("Kai");
  await clickButton("Create room");
  await page.waitForTimeout(700);
  expect(page.url().includes("/new/invite"), "没有进入邀请页");
  await page.getByRole("button", { name: /My share of the bill/ }).click();
  await page.waitForTimeout(800);
  expect(page.url().includes("/share"), `均摊模式应直接到个人结算：${page.url()}`);
  expect((await body()).includes("Estimated share"), "均摊结算页不对");
  roomCode = new URL(page.url()).searchParams.get("room");
  expect(await page.getByRole("button",{name:"View table progress"}).count()===0,"个人明细里存在重复的房间入口");
  await page.getByRole("link",{name:"Back to the invitation"}).click();
  await page.getByRole("button",{name:"View table progress"}).waitFor();
  await page.getByRole("button",{name:"My share of the bill"}).click();
  await page.getByRole("heading",{name:"Your share"}).waitFor();
});

await step("11 均摊：第二人加入后各 RM 12.00", async () => {
  await page.evaluate(() => {
    const code = sessionStorage.getItem("tablesplit.active-room");
    localStorage.setItem("tablesplit.shared." + code + ".identity", "f".repeat(48));
    const key = "tablesplit.me-" + code; sessionStorage.removeItem(key); localStorage.removeItem(key);
  });
  await page.goto(`${BASE}/b/${ROOM}?room=${roomCode}`, { waitUntil: "networkidle" });
  await page.locator(".join-name input").fill("Aina");
  await clickButton("Join table");
  await page.waitForTimeout(800);
  await page.goto(`${BASE}/new/table`, { waitUntil: "networkidle" });
  const text = await body();
  expect(text.includes("Grab ride"), "表格标题不是描述");
  expect(text.includes("Equal split"), "缺少均摊标识");
  expect((text.match(/RM 12\.00/g) || []).length >= 2, `均摊金额不对：${text}`);
  await shot("11R-equal-table");
});

await step("11 均摊：结算汇总", async () => {
  await page.getByRole("button", { name: "Settle bill" }).click();
  await page.getByRole("button", { name: "Confirm and settle" }).click();
  await page.waitForTimeout(800);
  const text = await body();
  expect(text.includes("Bill summary"), "没有进入汇总");
  expect(text.includes("Equal split"), "汇总缺少均摊标识");
  expect(text.includes("RM 24.00"), "均摊总额不对");
});

/* ---------- 10 retry and edge cases ---------- */
await step("10 识别失败页：两个出口", async () => {
  await page.goto(`${BASE}/new/retry`, { waitUntil: "networkidle" });
  expect((await body()).includes("Try another photo"), "标题不对");
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.waitForTimeout(600);
  expect(page.url().includes("/new/manual"), "没有进入手动记账");
});

await step("边界：错误房间号不进入正常加入页", async () => {
  const response = await page.goto(`${BASE}/b/ZZZZ`);
  // Dev returns 200 with the not-found body; production static export returns 404.
  const text = await body();
  expect(response.status() === 404 || text.includes("This page could not be found"), `错误房间号没有 404 兜底：${response.status()}`);
});

await step("边界：没加入就打开认领页会给出口", async () => {
  await page.evaluate(() => { const key = "tablesplit.me-" + sessionStorage.getItem("tablesplit.active-room"); localStorage.removeItem(key); sessionStorage.clear(); });
  await page.goto(`${BASE}/b/${ROOM}/dishes?room=${roomCode}`, { waitUntil: "networkidle" });
  expect((await body()).includes("Join the table"), "没有给出加入入口");
});

await step("边界：没有账单时表格页有兜底", async () => {
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto(`${BASE}/new/table`, { waitUntil: "networkidle" });
  const text = await body();
  expect(text.includes("No table yet") || text.includes("Start a bill"), "缺少空状态");
});

await step("边界：核对页直接 Continue 保留票面总额", async () => {
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto(`${BASE}/new/review`, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  // Difference handling was removed: Continue is always enabled and totals come from the scanned lines.
  expect(await page.getByRole("button", { name: "Continue" }).isEnabled(), "Continue 应该始终可点");
  await clickButton("Continue");
  await page.waitForTimeout(500);
  expect(page.url().includes("/new/payer"), "没能继续到收款信息");
  const bill = await page.evaluate(() => JSON.parse(localStorage.getItem("tablesplit.bill-" + sessionStorage.getItem("tablesplit.active-room"))));
  expect(bill.items.length === 3, `菜品数量不对：${bill.items?.length}`);
  expect(bill.roundingCents === 0, "不应该再有差额补偿");
  expect(bill.receiptTotalCents === 4176, `总额应该是三行加费用：${bill.receiptTotalCents}`);
});

await step("边界：刷新后账单数据还在", async () => {
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto(`${BASE}/new/review`, { waitUntil: "networkidle" });
  await page.locator(".review-add").click();
  await page.waitForTimeout(250);
  await page.locator(".receipt-editor label:nth-of-type(1) input").fill("Iced tea");
  await page.locator(".receipt-editor label:nth-of-type(2) input").fill("4.00");
  await page.locator(".receipt-editor .button--primary").click();
  await page.waitForTimeout(300);
  await clickButton("Continue");
  await page.waitForTimeout(500);
  await page.reload({ waitUntil: "networkidle" });
  expect((await body()).includes("Who paid?"), "刷新后页面丢了");
  const bill = await page.evaluate(() => JSON.parse(localStorage.getItem("tablesplit.bill-" + sessionStorage.getItem("tablesplit.active-room"))));
  expect(bill && bill.items.length === 4, "刷新后账单数据丢了");
});

await browser.close();
stopServer();

function stopServer() {
  if (!server) return;
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {
    server.kill();
  }
}



const failed = results.filter(item => !item.ok);
// The only expected console noise is the browser logging the deliberate 404 room.
const unexpected = [...new Set(consoleErrors)].filter(entry => !entry.startsWith("Failed to load resource"));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (unexpected.length) console.log(`console errors: ${unexpected.slice(0, 5).join(" | ")}`);
if (failed.length) {
  console.log("screenshots: e2e/screenshots/");
  process.exit(1);
}
