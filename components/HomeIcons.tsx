type IconName = "receipt" | "camera" | "upload";

export function HomeIcon({ name }: { name: IconName }) {
  return (
    <svg className="home-icon" width="24" height="24" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true">
      {name === "receipt" && (
        <>
          <path d="M4 3l2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2v18l-2-2-2 2-2-2-2 2-2-2-2 2-2-2-2 2V3Z" />
          <path d="M8 9h8M8 13h8M8 17h4" />
        </>
      )}
      {name === "camera" && (
        <>
          <path d="M14.5 4h-5L7.5 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.5l-2-3Z" />
          <circle cx="12" cy="13" r="3" />
        </>
      )}
      {name === "upload" && (
        <>
          <path d="M12 16V3m-5 5 5-5 5 5" />
          <path d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
        </>
      )}
    </svg>
  );
}

// Figma includes system chrome for reference. Actual phones draw their own.
export function PreviewStatusBar() {
  return (
    <div className="preview-status" aria-hidden="true">
      <span>9:41</span>
      <svg width="78" height="18" viewBox="0 0 78 18" fill="currentColor">
        <rect x="1" y="12" width="3" height="4" rx=".6" />
        <rect x="6" y="9" width="3" height="7" rx=".6" />
        <rect x="11" y="6" width="3" height="10" rx=".6" />
        <rect x="16" y="3" width="3" height="13" rx=".6" />
        <path d="M24 6a14 14 0 0 1 18 0l-2 2a11 11 0 0 0-14 0zm4 4a8 8 0 0 1 10 0l-2 2a5 5 0 0 0-6 0zm3 4a3 3 0 0 1 4 0l-2 2z" />
        <rect x="49" y="4" width="24" height="11" rx="3" fill="none" stroke="currentColor" strokeOpacity=".5" />
        <rect x="51" y="6" width="20" height="7" rx="1.5" />
        <rect x="74.5" y="7" width="2" height="5" rx="1" opacity=".5" />
      </svg>
    </div>
  );
}
