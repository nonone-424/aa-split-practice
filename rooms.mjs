import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";

import { mkdirSync, readFileSync, renameSync, writeFileSync, unlinkSync } from "node:fs";

const directory = resolve(process.env.ROOM_DATA_DIR || ".room-data");
mkdirSync(directory, {recursive:true, mode:0o700});

function readRoom(code) {
  const file = resolve(directory, code + ".json");
  try {
    const room = JSON.parse(readFileSync(file,"utf8"));
    if (Date.now() < room.expires) return room;
    unlinkSync(file);
  } catch (error) { if (error.code !== "ENOENT") throw error; }
}

function writeRoom(code,room) {
  const file = resolve(directory, code + ".json");
  writeFileSync(file + ".tmp",JSON.stringify(room),{mode:0o600});
  renameSync(file + ".tmp",file);
}
const root = resolve(process.env.TABLESPLIT_WEB_DIR || "../aa-split-practice/out");
const mime = { ".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".svg":"image/svg+xml", ".png":"image/png", ".txt":"text/plain", ".woff2":"font/woff2" };
const id = () => randomBytes(24).toString("hex");
const memberId = token => "member-" + createHash("sha256").update(token).digest("hex").slice(0,32);
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const json = (code, data) => { res.writeHead(code, {"Content-Type":"application/json","Cache-Control":"no-store"}); res.end(JSON.stringify(data)); };
  try {
    if (!url.pathname.startsWith("/api/rooms/")) {
      if (req.method !== "GET" && req.method !== "HEAD") return fail(405, "Method not allowed");
      let file = resolve(root, "." + decodeURIComponent(url.pathname));
      if (file !== root && !file.startsWith(root + sep)) return fail(404, "Page not found");
      if ((await stat(file)).isDirectory()) file = resolve(file, "index.html");
      const data = await readFile(file);
      res.writeHead(200, {"Content-Type":mime[extname(file)] || "application/octet-stream","Referrer-Policy":"no-referrer"});
      return res.end(req.method === "HEAD" ? undefined : data);
    }
    const origin = req.headers.origin;
    if (origin && origin !== "capacitor://localhost" && origin !== "http://" + req.headers.host && origin !== process.env.ROOM_PUBLIC_ORIGIN) return fail(403,"Origin unavailable");
    if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Headers","Content-Type, Authorization, X-Invite");
    res.setHeader("Access-Control-Allow-Methods","GET, POST, OPTIONS");
    if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    const [,code,action] = url.pathname.match(/^\/api\/rooms\/([A-F0-9]{8})(?:\/(publish|join|claim|ready|settle|paid|review))?$/) || [];
    if (!code) return fail(404,"Unknown room");
    if (req.method !== (action ? "POST":"GET")) return fail(405,"Method not allowed");
    const token = req.headers.authorization?.replace(/^Bearer /,"") || "";
    if (!/^[a-f0-9]{48}$/.test(token)) return fail(403,"Missing device identity");
    let data = {};
    if (action) {
      const chunks = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > 8*1024*1024) return fail(413,"Payment QR is too large"); chunks.push(chunk); }
      try { data = JSON.parse(Buffer.concat(chunks).toString()); } catch { return fail(400,"Invalid request"); }
    }
    let room = readRoom(code);
    if (action === "publish") {
      if (!room) {
        const b = data.bill;
        if (b?.roomCode !== code || !b?.payer?.name || !Array.isArray(b.members) || !Array.isArray(b.items) || b.settled) return fail(400,"Invalid bill");
        room = {bill:b, owner:token, invite:id(), revision:1, expires:Date.now()+86400000};
        writeRoom(code,room);
      }
      if (room.owner !== token) return fail(409,"Room code already in use");
      return json(200,{bill:room.bill,invite:room.invite,revision:room.revision});
    }
    if (!room) return fail(404,"Room expired or unavailable");
    if (room.owner !== token && req.headers["x-invite"] !== room.invite) return fail(403,"Open the original invite link");
    const b = room.bill;
    const who = room.owner === token ? b.payer.memberId : memberId(token);
    let me = b.members.find(m=>m.id === who);
    if (["join","claim","ready","settle"].includes(action) && b.settled) return fail(409,"The table has settled");
    if (action === "join" && !me) {
      if (typeof data.name !== "string" || !data.name.trim() || !/^#[0-9a-f]{6}$/i.test(data.colour)) return fail(400,"Enter a name and colour");
      me = {id:who,name:data.name.trim().slice(0,60),colour:data.colour,claims:[],paid:false}; b.members.push(me);
    }
    if (action === "claim") {
      if (!me || !b.items.some(i=>i.id===data.itemId) || typeof data.selected !== "boolean") return fail(400,"Invalid claim");
      me.ready = false;
      me.claims = me.claims.filter(i=>i!==data.itemId);
      if (data.selected) me.claims.push(data.itemId);
    }
    if (action === "ready") {
      if (!me || b.mode !== "dishes" || typeof data.ready !== "boolean") return fail(400,"Invalid selection status");
      me.ready = data.ready;
    }
    if (action === "settle") {
      if (room.owner !== token) return fail(403,"Only the payer can settle");
      const missing = b.mode === "equal" ? [] : b.items.filter(i=>!b.members.some(m=>m.claims.includes(i.id))).map(i=>i.id);
      if (!b.members.length || JSON.stringify(missing)!==JSON.stringify(data.ids) || JSON.stringify(b.members.map(m=>m.id))!==JSON.stringify(data.members)) return fail(409,"The table changed. Review it before settling.");
      const unfinished = b.mode === "equal" ? [] : b.members.filter(m => !m.ready).map(m=>m.id);
      if (JSON.stringify(unfinished) !== JSON.stringify(data.unfinished ?? [])) return fail(409,"Picking status changed. Review the table.");
      b.tableSharedItemIds=missing;
      for (const m of b.members) m.claims.push(...missing);
      b.settled=true;
    }
    if (action === "paid") {
      if (!me || !b.settled || who===b.payer.memberId || typeof data.paid!=="boolean") return fail(409,"Payment unavailable");
      me.paid=data.paid;
      if (!data.paid) me.needsReview=false;
    }
    if (action === "review") {
      const target = b.members.find(m=>m.id===data.memberId);
      if (token !== room.owner || !b.settled || !target?.paid || target.id===b.payer.memberId || typeof data.flag !== "boolean") return fail(403,"Transfer review unavailable");
      target.needsReview = data.flag;
    }
    if (action) { room.revision++; writeRoom(code,room); }
    json(200,{bill:b,memberId:me?.id,revision:room.revision});
  } catch (e) { json(e.status || (e.code==="ENOENT"?404:500),{error:e.status?e.message:"Unavailable"}); }
}).listen(Number(process.env.ROOM_PORT || 3828),process.env.ROOM_HOST || "127.0.0.1");
