import { Capacitor, CapacitorHttp } from "@capacitor/core";
import type { Bill } from "./bill";
import { memberUrl, saveBill, loadBill, setCurrentMemberId, clearCurrentMemberId, getCurrentMemberId } from "./practice-room";

const prefix = (code: string) => "tablesplit.shared." + code;
const revisions = new Map<string, number>();
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2,"0")).join("");

export function roomOrigin(code: string) {
  if (!Capacitor.isNativePlatform()) return location.origin;
  return localStorage.getItem(prefix(code) + ".origin")
    || (shared(code) ? process.env.NEXT_PUBLIC_LEGACY_ROOM_ORIGIN : undefined)
    || process.env.NEXT_PUBLIC_ROOM_ORIGIN || "";
}
export function shared(code: string) { return Boolean(localStorage.getItem(prefix(code))); }
export function roomRevision(code: string) { return revisions.get(code); }

export function acceptInvite(code: string) {
  const invite = new URLSearchParams(location.hash.slice(1)).get("invite");
  if (invite && /^[a-f0-9]{48}$/.test(invite)) localStorage.setItem(prefix(code),invite);
}

export async function roomRequest(code: string, action = "", data?: unknown) {
  // Room codes are always eight hex digits; normalise crafted values before
  // they reach the URL.
  if (!/^[A-F0-9]{8}$/.test(code)) throw new Error("Invalid room code");
  const origin = roomOrigin(code);
  if (!origin) throw new Error("Shared rooms are not configured for this build.");
  const identityKey = prefix(code) + ".identity";
  let identity = localStorage.getItem(identityKey);
  if (!identity) { identity = token(); localStorage.setItem(identityKey,identity); }
  const knownRevision = revisions.get(code);
  const url = origin + "/api/rooms/" + code + (action ? "/" + action : knownRevision !== undefined && loadBill(code) ? `?revision=${knownRevision}` : "");
  const method = action ? "POST" : "GET";
  const headers = { Authorization:"Bearer " + identity, "X-Invite":localStorage.getItem(prefix(code)) || "", ...(action ? {"Content-Type":"application/json"} : {}) };
  let result;
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.request({url, method, headers, data, connectTimeout:6000, readTimeout:10000});
    if (response.status !== 200) throw Object.assign(new Error(response.data?.error || "Could not reach the shared room."),{status:response.status});
    result = response.data;
  } else {
    const response = await fetch(url, {method, headers, cache:"no-store", signal:AbortSignal.timeout(10000), body: action ? JSON.stringify(data) : undefined});
    result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || "Could not reach the shared room."),{status:response.status});
  }
  if (result.invite) localStorage.setItem(prefix(code),result.invite);
  localStorage.setItem(prefix(code) + ".origin",origin);
  if (!result.unchanged && result.revision >= (revisions.get(code) ?? 0)) {
    revisions.set(code,result.revision);
    saveBill(result.bill);
    if (result.memberId) setCurrentMemberId(code,result.memberId);
    else if (!result.bill.members.some((m:Bill["members"][number])=>m.id===getCurrentMemberId(code))) clearCurrentMemberId(code);
  }
  localStorage.setItem(prefix(code) + ".lastSync", String(Date.now()));
  window.dispatchEvent(new CustomEvent("tablesplit-sync", {detail:{code, ok:true}}));
  return loadBill(code) ?? result.bill as Bill;
}

export function lastRoomSync(code: string) {
  return Number(localStorage.getItem(prefix(code) + ".lastSync")) || 0;
}

export async function publishRoom(bill: Bill) {
  await roomRequest(bill.roomCode,"publish",{bill});
  return roomOrigin(bill.roomCode) + memberUrl(bill.roomCode) + "#invite=" + localStorage.getItem(prefix(bill.roomCode));
}

/** The shareable member link for a room already published by this device. */
export function inviteLink(code: string) {
  const invite = localStorage.getItem(prefix(code));
  if (!invite || !/^[a-f0-9]{48}$/.test(invite)) return "";
  return roomOrigin(code) + memberUrl(code) + "#invite=" + invite;
}
