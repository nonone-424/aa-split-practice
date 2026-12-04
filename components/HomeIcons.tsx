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
