export type BillItem = { id: string; name: string; cents: number };

export type Member = {
  id: string;
  name: string;
  colour: string;
  /** Item ids this member has claimed. */
  claims: string[];
  paid: boolean;
};

export type BillMode = "dishes" | "equal";

export type Bill = {
  roomCode: string;
  /** dishes = everyone claims their own plates, equal = one total split evenly. */
  mode: BillMode;
  /** Equal-split bills carry the description typed on the manual screen. */
  title: string;
  items: BillItem[];
  serviceCents: number;
  sstCents: number;
  roundingCents: number;
  receiptTotalCents: number;
  payer: { name: string; phone: string; qrDataUrl: string };
  members: Member[];
  settled: boolean;
  createdAt: number;
};

export type MemberShare = {
  memberId: string;
  subtotalCents: number;
  serviceCents: number;
  sstCents: number;
  roundingCents: number;
  totalCents: number;
};

export type SplitResult = {
  shares: MemberShare[];
  unclaimedItemIds: string[];
  itemsTotalCents: number;
  allocatedTotalCents: number;
  billTotalCents: number;
};

/**
 * Splits `total` into integer parts weighted by `weights`.
 * Remainders go to the largest fractional parts first, so the parts always sum to `total`.
 */
export function distributeRemainder(total: number, weights: number[], offset = 0): number[] {
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  if (weightSum <= 0) return weights.map(() => 0);
  const exact = weights.map(weight => (total * weight) / weightSum);
  const parts = exact.map(value => Math.floor(value));
  let remainder = total - parts.reduce((sum, part) => sum + part, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  // Rotating the starting point keeps one-cent remainders from always landing on the same person.
  const start = ((offset % order.length) + order.length) % order.length;
  const rotated = [...order.slice(start), ...order.slice(0, start)];
  for (let step = 0; remainder > 0; step += 1, remainder -= 1) {
    parts[rotated[step % rotated.length].index] += 1;
  }
  return parts;
}

/**
 * Core split rules from the competition brief:
 * - an item claimed by one person is paid by that person;
 * - an item claimed by several people is split equally between them;
 * - service charge and SST follow each person's share of the claimed subtotal;
 * - a receipt rounding line is carried by the payer.
 * Unclaimed items are reported instead of being guessed (PDF rule).
 */
export function computeSplit(bill: Bill): SplitResult {
  if (bill.mode === "equal") return computeEqualSplit(bill);
  const subtotals = new Map<string, number>(bill.members.map(member => [member.id, 0]));
  const unclaimedItemIds: string[] = [];
  let itemsTotalCents = 0;

  for (const [itemIndex, item] of bill.items.entries()) {
    itemsTotalCents += item.cents;
    const claimants = bill.members.filter(member => member.claims.includes(item.id));
    if (claimants.length === 0) {
      unclaimedItemIds.push(item.id);
      continue;
    }
    const parts = distributeRemainder(item.cents, claimants.map(() => 1), itemIndex);
    claimants.forEach((member, index) => {
      subtotals.set(member.id, (subtotals.get(member.id) ?? 0) + parts[index]);
    });
  }

  const claimedSubtotal = Array.from(subtotals.values()).reduce((sum, value) => sum + value, 0);
  const weights = bill.members.map(member => subtotals.get(member.id) ?? 0);
  // While dishes are unclaimed, only the claimed portion of the charges is allocated,
  // so nobody is charged tax or service for food that has not been claimed yet.
  const claimedRatio = itemsTotalCents > 0 ? claimedSubtotal / itemsTotalCents : 0;
  const allocatedService = Math.round(bill.serviceCents * claimedRatio);
  const allocatedSst = Math.round(bill.sstCents * claimedRatio);
  const serviceParts = distributeRemainder(allocatedService, weights);
  const sstParts = distributeRemainder(allocatedSst, weights);

  const payerIndex = Math.max(0, bill.members.findIndex(member => member.name === bill.payer.name));
  const shares: MemberShare[] = bill.members.map((member, index) => {
    const subtotalCents = subtotals.get(member.id) ?? 0;
    const serviceCents = serviceParts[index];
    const sstCents = sstParts[index];
    const roundingCents = index === payerIndex ? bill.roundingCents : 0;
    return {
      memberId: member.id,
      subtotalCents,
      serviceCents,
      sstCents,
      roundingCents,
      totalCents: subtotalCents + serviceCents + sstCents + roundingCents,
    };
  });

  return {
    shares,
    unclaimedItemIds,
    itemsTotalCents,
    allocatedTotalCents: claimedSubtotal + allocatedService + allocatedSst + bill.roundingCents,
    billTotalCents: bill.receiptTotalCents,
  };
}

function computeEqualSplit(bill: Bill): SplitResult {
  const weights = bill.members.map(() => 1);
  const parts = distributeRemainder(bill.receiptTotalCents, weights);
  const shares: MemberShare[] = bill.members.map((member, index) => ({
    memberId: member.id,
    subtotalCents: parts[index],
    serviceCents: 0,
    sstCents: 0,
    roundingCents: 0,
    totalCents: parts[index],
  }));
  return {
    shares,
    unclaimedItemIds: [],
    itemsTotalCents: bill.receiptTotalCents,
    allocatedTotalCents: bill.members.length > 0 ? bill.receiptTotalCents : 0,
    billTotalCents: bill.receiptTotalCents,
  };
}

export function shareFor(result: SplitResult, memberId: string): MemberShare | null {
  return result.shares.find(share => share.memberId === memberId) ?? null;
}
