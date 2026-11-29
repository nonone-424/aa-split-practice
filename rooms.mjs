import { createServer } from "node:http";
import { applyRoomAction, fail, roomPath } from "./room-actions.mjs";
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
const mime = { ".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".svg":"image/svg+xml", ".png":"image/png", ".txt":"text/plain", ".woff2":"font/woff2", ".webmanifest":"application/manifest+json" };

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
    const [,code,action] = url.pathname.match(roomPath) || [];
    if (!code) return fail(404,"Unknown room");
    if (req.method !== (action ? "POST":"GET")) return fail(405,"Method not allowed");
    const token = req.headers.authorization?.replace(/^Bearer /,"") || "";
    if (!/^[a-f0-9]{48}$/.test(token)) return fail(403,"Missing device identity");
    let data = {};
    if (action) {
      const chunks = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > 8*1024*1024) return fail(413,"Payment QR is too large"); chunks.push(chunk); }
      try { data = JSON.parse(Buffer.concat(chunks).toString()); } catch { return fail(400,"Invalid request"); }
      if (!data || typeof data !== "object" || Array.isArray(data)) return fail(400,"Invalid request");
    }
    const result = applyRoomAction(readRoom(code), {code,action,token,invite:req.headers["x-invite"],data});
    if (result.changed) writeRoom(code,result.room);
    json(200,!action && url.searchParams.get("revision")===String(result.response.revision) ? {unchanged:true,revision:result.response.revision} : result.response);
  } catch (e) { json(e.status || (e.code==="ENOENT"?404:500),{error:e.status?e.message:"Unavailable"}); }
}).listen(Number(process.env.ROOM_PORT || 3828),process.env.ROOM_HOST || "127.0.0.1");
