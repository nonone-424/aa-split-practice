import { computeSplit } from "./bill-calculation.mjs";

// Caller identity is hashed with WebCrypto in the Worker before we get here,
// because SubtleCrypto is async and the action logic is synchronous.
export function newInvite() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => byte.toString(16).padStart(2, "0")).join("");
}
export const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
export const roomPath = /^\/api\/rooms\/([A-F0-9]{8})(?:\/(publish|join|claim|ready|settle|paid|review|remove|leave))?$/;

function validBill(b,code) {
  const text = (value, max) => typeof value === "string" && value.length <= max;
  const cents = value => Number.isSafeInteger(value) && Math.abs(value) <= 100000000;
  if (!b || b.roomCode !== code || !["equal","dishes"].includes(b.mode) || b.settled || !text(b.title,200) || !Number.isFinite(b.createdAt)) return false;
  if (![b.receiptTotalCents,b.serviceCents,b.sstCents,b.roundingCents].every(cents)) return false;
  if (!b.payer || !text(b.payer.name,120) || !b.payer.name.trim() || !text(b.payer.phone,30) || !text(b.payer.qrDataUrl,3500000)) return false;
  if (b.payer.qrDataUrl && !/^data:image\/[a-z0-9.+-]+;base64,/i.test(b.payer.qrDataUrl)) return false;
  if (!Array.isArray(b.items) || b.items.length > 1000 || !b.items.every(i => i && text(i.id,160) && text(i.name,300) && cents(i.cents))) return false;
  if (!Array.isArray(b.members) || b.members.length > 100 || !b.members.every(m => m && text(m.id,160) && text(m.name,120) && /^#[0-9a-f]{6}$/i.test(m.colour) && Array.isArray(m.claims) && m.claims.every(id=>b.items.some(i=>i.id===id)))) return false;
  return new Set(b.items.map(i=>i.id)).size === b.items.length && new Set(b.members.map(m=>m.id)).size === b.members.length && (b.payer.memberId == null || b.members.some(m=>m.id===b.payer.memberId));
}

export function applyRoomAction(room, {code, action, token, callerId, invite, data}) {
  if (action === "publish") {
    let changed = false;
    if (!room) {
      const b = data.bill;
      if (!validBill(b,code)) return fail(400,"Invalid bill");
      delete b.settlement;
      room = {bill:b, owner:token, invite:newInvite(), revision:1, expires:Date.now()+7*86400000};
      changed = true;
    }
    if (room.owner !== token) return fail(409,"Room code already in use");
    return {room,changed,response:{bill:room.bill,invite:room.invite,revision:room.revision}};
  }
  if (!room) return fail(404,"Room expired or unavailable");
  if (room.owner !== token && invite !== room.invite) return fail(403,"Open the original invite link");
  const b = room.bill;
  const who = room.owner === token ? b.payer.memberId : callerId;
  let me = b.members.find(m=>m.id === who);
  if (["join","claim","ready","settle","remove","leave"].includes(action) && b.settled) return fail(409,"The table has settled");
  if (action === "join" && !me) {
    if (typeof data.name !== "string" || !data.name.trim() || !/^#[0-9a-f]{6}$/i.test(data.colour)) return fail(400,"Enter a name and colour");
    if (b.members.length >= 100) return fail(409,"This table is full");
    me = {id:who,name:data.name.trim().slice(0,60),colour:data.colour,claims:[],paid:false}; b.members.push(me);
  }
  if (action === "claim") {
    if (!me || !b.items.some(i=>i.id===data.itemId) || typeof data.selected !== "boolean") return fail(400,"Invalid claim");
    me.ready = false;
    me.claims = me.claims.filter(i=>i!==data.itemId);
    if (data.selected) me.claims.push(data.itemId);
  }
  if (action === "remove" || action === "leave") {
    if (action === "remove" && token !== room.owner) return fail(403,"Only the payer can remove a member");
    const target = action === "leave" ? me?.id : data.memberId;
    if (!target || target === b.payer.memberId || !b.members.some(m=>m.id===target)) return fail(400,"Member unavailable");
    b.members = b.members.filter(m=>m.id!==target);
    if (me?.id === target) me = undefined;
  }
  if (action === "ready") {
    if (!me || b.mode !== "dishes" || typeof data.ready !== "boolean") return fail(400,"Invalid selection status");
    me.ready = data.ready;
  }
  if (action === "settle") {
    if (room.owner !== token) return fail(403,"Only the payer can settle");
    if (data.revision !== undefined && data.revision !== room.revision) return fail(409,"The table changed. Review it before settling.");
    const missing = b.mode === "equal" ? [] : b.items.filter(i=>!b.members.some(m=>m.claims.includes(i.id))).map(i=>i.id);
    if (!b.members.length || JSON.stringify(missing)!==JSON.stringify(data.ids) || JSON.stringify(b.members.map(m=>m.id))!==JSON.stringify(data.members)) return fail(409,"The table changed. Review it before settling.");
    const unfinished = b.mode === "equal" ? [] : b.members.filter(m => !m.ready).map(m=>m.id);
    if (JSON.stringify(unfinished) !== JSON.stringify(data.unfinished ?? [])) return fail(409,"Picking status changed. Review the table.");
    b.tableSharedItemIds=missing;
    for (const m of b.members) m.claims.push(...missing);
    b.settled=true;
    const result=computeSplit(b);
    if(result.allocatedTotalCents!==b.receiptTotalCents || result.shares.some(s=>s.totalCents<0 || !Number.isSafeInteger(s.totalCents))) return fail(409,"The bill amounts do not balance. Review the receipt before settling.");
    b.settlement=result;
  }
  if (action === "paid") {
    if (!me || !b.settled || who===b.payer.memberId || typeof data.paid!=="boolean") return fail(409,"Payment unavailable");
    me.paid=data.paid;
    if (data.paid) { me.transferredAt ??= Date.now(); if (typeof data.note === "string") me.transferNote=data.note.trim().slice(0,200); }
    else { delete me.transferredAt; delete me.transferNote; }
    if (!data.paid) me.needsReview=false;
  }
  if (action === "review") {
    const target = b.members.find(m=>m.id===data.memberId);
    if (token !== room.owner || !b.settled || !target?.paid || target.id===b.payer.memberId || typeof data.flag !== "boolean") return fail(403,"Transfer review unavailable");
    target.needsReview = data.flag;
    target.reviewedAt = Date.now();
  }
  if (action) room.revision++;
  return {room,changed:Boolean(action),response:{bill:b,memberId:me?.id,revision:room.revision}};
}
