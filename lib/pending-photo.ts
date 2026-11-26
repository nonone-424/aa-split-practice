/** Hands the photo from the home screen to the review screen. */
export type PendingReceipt = { dataUrl: string; name: string };

let pending: PendingReceipt | null = null;

export function setPendingReceipt(receipt: PendingReceipt) {
  pending = receipt;
}

export function takePendingReceipt(): PendingReceipt | null {
  const receipt = pending;
  pending = null;
  return receipt;
}
