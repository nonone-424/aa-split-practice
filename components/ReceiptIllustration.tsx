import { useId } from "react";

export function ReceiptIllustration({ paired = false }: { paired?: boolean }) {
  const ink = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  if (paired) {
    return <img className="join-artwork" src="/cups-group.png" alt="" />;
  }
  return (
    <svg className="receipt-artwork" viewBox="0 0 392 344" aria-hidden="true" focusable="false">
      <defs>
        <filter id={ink} colorInterpolationFilters="sRGB">
          {/* Keep the printed pigments; let the page show through the pale paper. */}
          <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  -3.4 0 -3.8 0 6.8" />
        </filter>
        <linearGradient id={ink+"-edge"}>
          <stop stopColor="black" />
          <stop offset=".035" stopColor="white" />
          <stop offset=".965" stopColor="white" />
          <stop offset="1" stopColor="black" />
        </linearGradient>
        <mask id={ink+"-mask"}><rect width="392" height="344" fill={`url(#${ink}-edge)`} /></mask>
      </defs>
      <image href="/home-hero.jpg" width="392" height="344"
        filter={`url(#${ink})`} mask={`url(#${ink}-mask)`} />
    </svg>
  );
}
