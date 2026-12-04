import type { Bill, SplitResult } from "./bill";

export type DishFilter = "all" | "mine" | "unclaimed";

export function dishFilterSummary(bill: Bill, memberId: string, split: SplitResult, filter: DishFilter) {
  const claims = bill.members.find(member => member.id === memberId)?.claims ?? [];
  const items = bill.items.filter(item => filter === "all" || (filter === "mine"
    ? claims.includes(item.id)
    : !bill.members.some(member => member.claims.includes(item.id))));
  const totalCents = filter === "mine"
    ? split.shares.find(share => share.memberId === memberId)?.subtotalCents ?? 0
    : items.reduce((sum, item) => sum + item.cents, 0);
  const label = filter === "all" ? "All items total" : filter === "mine" ? "Your items so far" : "Unclaimed items total";
  return { items, totalCents, label };
}
