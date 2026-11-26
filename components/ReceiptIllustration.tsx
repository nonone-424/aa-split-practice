const items = [
  ["Nasi lemak", "12.00"],
  ["Mee goreng", "10.00"],
  ["Satay", "10.00"],
  ["Iced tea", "4.00"],
];

export function ReceiptIllustration() {
  return (
    <div className="receipt-scene" aria-hidden="true">
      <div className="receipt-halo" />
      <div className="scan-corner scan-corner--top-left" />
      <div className="scan-corner scan-corner--top-right" />
      <div className="scan-corner scan-corner--bottom-left" />
      <div className="scan-corner scan-corner--bottom-right" />
      <div className="receipt-paper">
        <p className="receipt-shop">KEDAI / 02</p>
        <p className="receipt-subtitle">RECEIPT</p>
        <div className="receipt-rule" />
        {items.map(([name, price]) => (
          <div key={name} className="receipt-row"><span>{name}</span><span>{price}</span></div>
        ))}
        <div className="receipt-rule" />
        <div className="receipt-row receipt-total"><span>TOTAL</span><span>RM 41.76</span></div>
        <div className="receipt-barcode" />
      </div>
      <div className="receipt-mark">✓</div>
    </div>
  );
}
