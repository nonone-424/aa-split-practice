import Link from "next/link";

export function BillHeader({ backHref, backLabel, title, description, navigationTitle = "New bill" }: {
  backHref: string;
  backLabel: string;
  title: string;
  description: string;
  navigationTitle?: string;
}) {
  return (
    <>
      <header className="bill-navigation">
        <Link href={backHref} className="bill-back" aria-label={backLabel}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        </Link>
        <span>{navigationTitle}</span>
      </header>
      <section className="bill-heading">
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </section>
    </>
  );
}
