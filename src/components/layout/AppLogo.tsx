/** The app's mark: a shop front in a rounded square. Colours come from `className`. */
export default function AppLogo({ className, size = "md" }: { className: string; size?: "sm" | "md" }) {
  return (
    <span className={`flex flex-shrink-0 items-center justify-center ${size === "sm" ? "h-8 w-8 rounded-lg" : "h-11 w-11 rounded-xl"} ${className}`}>
      <svg viewBox="0 0 24 24" className={size === "sm" ? "h-[18px] w-[18px]" : "h-6 w-6"} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3 9l1.5-5h15L21 9" />
        <path d="M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0" />
        <path d="M5 12v8h14v-8" />
        <path d="M10 20v-5h4v5" />
      </svg>
    </span>
  );
}
