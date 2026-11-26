import Image from "next/image";

export function ReceiptIllustration() {
  return (
    <Image className="receipt-artwork" src="/home-hero.jpg" alt=""
      width={392} height={344} unoptimized preload />
  );
}
