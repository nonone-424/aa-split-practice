import { payerMemberId, portionItems } from "./bill";
import type { Bill, BillItem, Member } from "./bill";

export const PRACTICE_ROOM_CODE = "K7M4";

// Every room code is eight hex digits; anything else came from a crafted URL,
// so normalise it to the safe practice room instead of passing it around.
export function safeRoomCode(code: string | null | undefined) {
  return code && /^[A-F0-9]{8}$/.test(code) ? code : PRACTICE_ROOM_CODE;
}

export function activeRoomCode() {
  return safeRoomCode(new URLSearchParams(window.location.search).get("room") || sessionStorage.getItem("tablesplit.active-room") || PRACTICE_ROOM_CODE);
}

export function startRoom() {
  let code: string;
  do {
    code = Array.from(crypto.getRandomValues(new Uint8Array(4)), n => n.toString(16).padStart(2, "0")).join("").toUpperCase();
  } while (loadBill(code));
  sessionStorage.setItem("tablesplit.active-room", code);
  return code;
}

// The bundled iOS app has one statically exported member route.
export function memberUrl(code: string, page = "") {
  return `/b/${PRACTICE_ROOM_CODE}${page}?${new URLSearchParams({ room: code })}`;
}

export const MEMBER_COLOURS = [
  { label: "Blue", value: "#2948B8" },
  { label: "Rust", value: "#9B5130" },
  { label: "Green", value: "#227353" },
  { label: "Teal", value: "#2B6688" },
  { label: "Purple", value: "#74438D" },
  { label: "Ochre", value: "#775929" },
] as const;

export const SAMPLE_RECEIPT = {
  items: [
    { id: "item-1", name: "Nasi lemak", cents: 1200 },
    { id: "item-2", name: "Mee goreng", cents: 1000 },
    { id: "item-3", name: "Satay", cents: 1000 },
  ] satisfies BillItem[],
  /** The AI scan in the sample intentionally misses this line (RM 4.00 iced tea). */
  missingItem: { id: "item-4", name: "Iced tea", cents: 400 } satisfies BillItem,
  serviceCents: 360,
  sstCents: 216,
  roundingCents: 0,
  receiptTotalCents: 4176,
};

const billKey = (code: string) => `tablesplit.bill-${code}`;
const meKey = (code: string) => `tablesplit.me-${code}`;

export function createBill(items: BillItem[], code = PRACTICE_ROOM_CODE): Bill {
  return {
    roomCode: code,
    mode: "dishes",
    title: "",
    items,
    serviceCents: SAMPLE_RECEIPT.serviceCents,
    sstCents: SAMPLE_RECEIPT.sstCents,
    roundingCents: SAMPLE_RECEIPT.roundingCents,
    receiptTotalCents: SAMPLE_RECEIPT.receiptTotalCents,
    payer: { name: "", phone: "", qrDataUrl: "" },
    members: [],
    settled: false,
    createdAt: Date.now(),
  };
}

export function createWholeBill(totalCents: number, title: string, code = PRACTICE_ROOM_CODE): Bill {
  return {
    roomCode: code,
    mode: "equal",
    title: title || "Whole bill",
    items: [{ id: "whole-bill", name: title || "Whole bill", cents: totalCents }],
    serviceCents: 0,
    sstCents: 0,
    roundingCents: 0,
    receiptTotalCents: totalCents,
    payer: { name: "", phone: "", qrDataUrl: "" },
    members: [],
    settled: false,
    createdAt: Date.now(),
  };
}

export function loadBill(code = PRACTICE_ROOM_CODE): Bill | null {
  try {
    const raw = localStorage.getItem(billKey(code));
    if (!raw) return null;
    const bill = JSON.parse(raw) as Bill;
    // Reject shapes this build cannot understand (older or newer drafts) so a
    // stale entry can never crash a page; structuredClone guards mutations.
    if (!bill || !Array.isArray(bill.items) || !Array.isArray(bill.members)) return null;
    if (typeof bill.mode !== "string" || typeof bill.receiptTotalCents !== "number") return null;
    return structuredClone(bill);
  } catch {
    return null;
  }
}

export function saveBill(bill: Bill): void {
  try {
    localStorage.setItem(billKey(bill.roomCode), JSON.stringify(bill));
  } catch {
    // The practice flow keeps working in memory for the current page.
  }
}

export function updateBill(code: string, updater: (bill: Bill) => Bill): Bill | null {
  const bill = loadBill(code);
  if (!bill) return null;
  const next = updater(bill);
  saveBill(next);
  return next;
}

export function ensureBill(code = PRACTICE_ROOM_CODE): Bill {
  const existing = loadBill(code);
  if (existing) return existing;
  const created = createBill([...SAMPLE_RECEIPT.items, SAMPLE_RECEIPT.missingItem], code);
  saveBill(created);
  return created;
}

export function newMemberId(): string {
  return `member-${crypto.randomUUID()}`;
}

export function addMember(bill: Bill, name: string, colour: string): Member {
  const trimmed = name.trim();
  const member: Member = { id: newMemberId(), name: trimmed, colour, claims: [], paid: false };
  bill.members.push(member);
  return member;
}

const ownerKey = (code: string) => `tablesplit.owner-${code}`;

/** Only the phone that created the room may settle or see the payer summary. */
export function setRoomOwner(code: string): void {
  try {
    localStorage.setItem(ownerKey(code), "1");
    sessionStorage.setItem(ownerKey(code), "1");
  } catch {
    // Ownership only matters for this session.
  }
}

export function isRoomOwner(code: string): boolean {
  try {
    return (localStorage.getItem(ownerKey(code)) ?? sessionStorage.getItem(ownerKey(code))) === "1";
  } catch {
    return false;
  }
}

export function setCurrentMemberId(code: string, memberId: string): void {
  try {
    localStorage.setItem(meKey(code), memberId);
    sessionStorage.setItem(meKey(code), memberId);
  } catch {
    // Identity only matters for the current practice session.
  }
}

export function getCurrentMemberId(code: string): string | null {
  try {
    return (localStorage.getItem(meKey(code)) ?? sessionStorage.getItem(meKey(code)));
  } catch {
    return null;
  }
}

export function clearCurrentMemberId(code:string) {
  localStorage.removeItem(meKey(code)); sessionStorage.removeItem(meKey(code));
}

export function toggleClaim(bill: Bill, memberId: string, itemId: string): Bill {
  if (bill.settled) return bill;
  const member = bill.members.find(entry => entry.id === memberId);
  if (!member) return bill;
  member.ready = false;
  member.claims = member.claims.includes(itemId)
    ? member.claims.filter(id => id !== itemId)
    : [...member.claims, itemId];
  return bill;
}

export function membersClaiming(bill: Bill, itemId: string): Member[] {
  return bill.members.filter(member => member.claims.includes(itemId));
}

export function markPaid(bill: Bill, memberId: string, paid: boolean, note?:string): Bill {
  const member = bill.members.find(entry => entry.id === memberId);
  if (bill.settled && member && member.id !== payerMemberId(bill)) { member.paid = paid; if (paid) {member.transferredAt ??= Date.now(); if(note!==undefined) member.transferNote=note.trim().slice(0,200);} else {member.needsReview = false; delete member.transferredAt; delete member.transferNote;} }
  return bill;
}

export function applyReviewItems(items: BillItem[], charges: {
  serviceCents: number; sstCents: number; receiptTotalCents: number;
}, adjustmentMode: Bill["adjustmentMode"]) {
  const bill = { ...createBill(portionItems(items), startRoom()), ...charges, adjustmentMode };
  saveBill(bill);
  return bill;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
