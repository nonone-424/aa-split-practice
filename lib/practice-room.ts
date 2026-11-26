export const PRACTICE_ROOM_CODE = "K7M4";

type PayerDraft = { name: string; phone: string; qr: File | null };
let payerDraft: PayerDraft | null = null;

export function savePayerDraft(draft: PayerDraft) {
  payerDraft = draft;
}

export function getPayerDraft() {
  return payerDraft;
}
