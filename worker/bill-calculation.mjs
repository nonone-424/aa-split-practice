// Generated from frontend lib/bill.ts. Keep the calculation identical across branches.
/**
 * Splits `total` into integer parts weighted by `weights`.
 * Remainders go to the largest fractional parts first, so the parts always sum to `total`.
 */
export function distributeRemainder(total, weights, offset = 0) {
    const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
    if (weightSum <= 0)
        return weights.map(() => 0);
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
export function payerMemberId(bill) {
    if (bill.payer.memberId !== undefined)
        return bill.payer.memberId;
    return bill.members.find(member => member.name === bill.payer.name)?.id ?? null;
}
/** Each serving can be claimed individually or shared by several diners. */
export function portionItems(items) {
    return items.flatMap(item => {
        const count = item.quantity ?? 1;
        if (!Number.isSafeInteger(count) || count <= 1 || count > 100)
            return [item];
        const base = Math.floor(item.cents / count);
        return Array.from({ length: count }, (_, i) => ({
            id: item.id + "-portion-" + (i + 1),
            name: item.name + " · " + (i + 1) + "/" + count,
            cents: base + (i < item.cents % count ? 1 : 0),
        }));
    });
}
export function computeSplit(bill) {
    if (bill.settled && bill.settlement)
        return bill.settlement;
    if (bill.mode === "equal")
        return computeEqualSplit(bill);
    const subtotals = new Map(bill.members.map(member => [member.id, 0]));
    const unclaimedItemIds = [];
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
    const difference = bill.adjustmentMode
        ? bill.receiptTotalCents - itemsTotalCents - bill.serviceCents - bill.sstCents - bill.roundingCents
        : 0;
    const gross = weights.map((weight, i) => weight + serviceParts[i] + sstParts[i]);
    const adjustmentWeights = bill.adjustmentMode === "equal" ? weights.map(() => 1) : gross;
    const allocatedDifference = bill.adjustmentMode === "proportional" ? Math.round(difference * claimedRatio) : difference;
    const adjustments = distributeRemainder(allocatedDifference, adjustmentWeights);
    const payerIndex = bill.members.findIndex(member => member.id === payerMemberId(bill));
    const roundingParts = payerIndex < 0 ? distributeRemainder(bill.roundingCents, weights) : [];
    const shares = bill.members.map((member, index) => {
        const subtotalCents = subtotals.get(member.id) ?? 0;
        const serviceCents = serviceParts[index];
        const sstCents = sstParts[index];
        const roundingCents = payerIndex < 0 ? roundingParts[index] : index === payerIndex ? bill.roundingCents : 0;
        return {
            memberId: member.id,
            adjustmentCents: adjustments[index],
            subtotalCents,
            serviceCents,
            sstCents,
            roundingCents,
            totalCents: adjustments[index] + subtotalCents + serviceCents + sstCents + roundingCents,
        };
    });
    return {
        shares,
        unclaimedItemIds,
        itemsTotalCents,
        allocatedTotalCents: shares.reduce((sum, share) => sum + share.totalCents, 0),
        billTotalCents: bill.receiptTotalCents,
    };
}
function computeEqualSplit(bill) {
    const weights = bill.members.map(() => 1);
    const parts = distributeRemainder(bill.receiptTotalCents, weights);
    const shares = bill.members.map((member, index) => ({
        memberId: member.id,
        adjustmentCents: 0,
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
export function settleBill(bill, confirmed = []) {
    if (bill.settled || !bill.members.length)
        return bill;
    const ids = computeSplit(bill).unclaimedItemIds;
    if (ids.length !== confirmed.length || ids.some(id => !confirmed.includes(id)))
        return bill;
    const next = { ...bill, settled: true, settlement: undefined, tableSharedItemIds: ids,
        members: ids.length ? bill.members.map(m => ({ ...m, claims: [...m.claims, ...ids] })) : bill.members };
    const result = computeSplit(next);
    if (result.allocatedTotalCents !== next.receiptTotalCents || result.shares.some(s => s.totalCents < 0))
        return bill;
    return { ...next, settlement: result };
}
export function shareFor(result, memberId) {
    return result.shares.find(share => share.memberId === memberId) ?? null;
}
