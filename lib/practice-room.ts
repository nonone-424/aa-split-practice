import type { Bill, BillItem, Member } from "./bill";

export const PRACTICE_ROOM_CODE = "K7M4";

/** Line used when the scanned items do not add up to the receipt total. */
export const UNSCANNED_ITEM_ID = "unscanned-line";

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
    if (!bill || !Array.isArray(bill.items) || !Array.isArray(bill.members)) return null;
    return bill;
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

let memberSequence = 0;
export function newMemberId(): string {
  memberSequence += 1;
  return `member-${Date.now().toString(36)}-${memberSequence}`;
}

export function addMember(bill: Bill, name: string, colour: string): Member {
  const trimmed = name.trim();
  const existing = bill.members.find(member => member.name.toLowerCase() === trimmed.toLowerCase());
  if (existing) {
    existing.colour = colour;
    return existing;
  }
  const member: Member = { id: newMemberId(), name: trimmed, colour, claims: [], paid: false };
  bill.members.push(member);
  // Whatever the receipt shows but the scanner missed belongs to whoever paid.
  const gapLine = bill.items.find(item => item.id === UNSCANNED_ITEM_ID);
  if (gapLine && trimmed.toLowerCase() === bill.payer.name.trim().toLowerCase() && !member.claims.includes(gapLine.id)) {
    member.claims.push(gapLine.id);
  }
  return member;
}

const ownerKey = (code: string) => `tablesplit.owner-${code}`;

/** Only the phone that created the room may settle or see the payer summary. */
export function setRoomOwner(code: string): void {
  try {
    sessionStorage.setItem(ownerKey(code), "1");
  } catch {
    // Ownership only matters for this session.
  }
}

export function isRoomOwner(code: string): boolean {
  try {
    return sessionStorage.getItem(ownerKey(code)) === "1";
  } catch {
    return false;
  }
}

export function setCurrentMemberId(code: string, memberId: string): void {
  try {
    sessionStorage.setItem(meKey(code), memberId);
  } catch {
    // Identity only matters for the current practice session.
  }
}

export function getCurrentMemberId(code: string): string | null {
  try {
    return sessionStorage.getItem(meKey(code));
  } catch {
    return null;
  }
}

export function toggleClaim(bill: Bill, memberId: string, itemId: string): Bill {
  const member = bill.members.find(entry => entry.id === memberId);
  if (!member) return bill;
  member.claims = member.claims.includes(itemId)
    ? member.claims.filter(id => id !== itemId)
    : [...member.claims, itemId];
  return bill;
}

export function membersClaiming(bill: Bill, itemId: string): Member[] {
  return bill.members.filter(member => member.claims.includes(itemId));
}

export function markPaid(bill: Bill, memberId: string, paid: boolean): Bill {
  const member = bill.members.find(entry => entry.id === memberId);
  if (member) member.paid = paid;
  return bill;
}

/** Re-applies edited receipt lines while keeping the room identity intact. */
export function applyReviewItems(
  items: BillItem[],
  code = PRACTICE_ROOM_CODE,
  charges?: { serviceCents?: number; sstCents?: number },
): Bill {
  const existing = loadBill(code);
  const serviceCents = charges?.serviceCents ?? SAMPLE_RECEIPT.serviceCents;
  const sstCents = charges?.sstCents ?? SAMPLE_RECEIPT.sstCents;
  const base = {
    ...createBill(items, code),
    roundingCents: 0,
    serviceCents,
    sstCents,
    // The bill is exactly what the scanned lines add up to.
    receiptTotalCents: items.reduce((sum, item) => sum + item.cents, 0) + serviceCents + sstCents,
  };
  if (!existing) {
    saveBill(base);
    return base;
  }
  const validIds = new Set(items.map(item => item.id));
  const next: Bill = {
    ...base,
    payer: existing.payer,
    settled: false,
    createdAt: existing.createdAt,
    members: existing.members.map(member => ({
      ...member,
      claims: member.claims.filter(id => validIds.has(id)),
      paid: false,
    })),
  };
  saveBill(next);
  return next;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
