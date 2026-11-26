export const PRACTICE_ROOM_CODE = "K7M4";

export const MEMBER_COLOURS = [
  { label: "Blue", value: "#2948B8" },
  { label: "Rust", value: "#9B5130" },
  { label: "Green", value: "#227353" },
  { label: "Teal", value: "#2B6688" },
  { label: "Purple", value: "#74438D" },
  { label: "Ochre", value: "#775929" },
] as const;
export type GuestDraft = { name: string; colour: string };

export function saveGuestDraft(code: string, draft: GuestDraft) {
  try {
    sessionStorage.setItem(`tablesplit.practice-guest-${code}`, JSON.stringify(draft));
  } catch {
    // The local practice flow still works when storage is unavailable.
  }
}

export function getGuestDraft(code: string): GuestDraft | null {
  try {
    const saved = sessionStorage.getItem(`tablesplit.practice-guest-${code}`);
    if (!saved) return null;
    const draft = JSON.parse(saved) as GuestDraft;
    if (typeof draft.name !== "string" || !draft.name.trim() || !MEMBER_COLOURS.some(colour => colour.value === draft.colour)) return null;
    return draft;
  } catch {
    return null;
  }
}

type PayerDraft = { name: string; phone: string; qr: File | null };
let payerDraft: PayerDraft | null = null;

export function savePayerDraft(draft: PayerDraft) {
  payerDraft = draft;
}

export function getPayerDraft() {
  return payerDraft;
}
