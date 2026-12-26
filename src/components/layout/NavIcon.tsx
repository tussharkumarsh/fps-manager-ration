/** Line icons for the header and page details; 20px, drawn in the current text colour. */
const PATHS: Record<string, string[]> = {
  dashboard: ["M4 13h6V4H4z", "M14 20h6v-9h-6z", "M4 20h6v-3H4z", "M14 7h6V4h-6z"],
  transactions: ["M8 6h12", "M8 12h12", "M8 18h12", "M4 6h.01", "M4 12h.01", "M4 18h.01"],
  customers: ["M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1", "M9.5 10a3 3 0 100-6 3 3 0 000 6z", "M21 19v-1a4 4 0 00-3-3.87", "M15.5 4.13a3 3 0 010 5.74"],
  inventory: ["M21 8l-9-5-9 5 9 5 9-5z", "M3 8v8l9 5 9-5V8", "M12 13v8"],
  reports: ["M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z", "M14 3v6h6", "M8 13h8", "M8 17h5"],
  otherShops: ["M3 9l1.5-5h15L21 9", "M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0", "M5 12v8h14v-8"],
  sync: ["M21 12a9 9 0 01-15.5 6.2L3 16", "M3 12a9 9 0 0115.5-6.2L21 8", "M21 3v5h-5", "M3 21v-5h5"],
  profile: ["M20 21v-1a5 5 0 00-5-5H9a5 5 0 00-5 5v1", "M12 11a4 4 0 100-8 4 4 0 000 8z"],
  dealers: ["M3 21h18", "M5 21V8l7-5 7 5v13", "M9 21v-6h6v6"],
  settings: ["M12 15a3 3 0 100-6 3 3 0 000 6z", "M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z"],
  signOut: ["M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4", "M16 17l5-5-5-5", "M21 12H9"],
  collapse: ["M15 18l-6-6 6-6"],
  expand: ["M9 18l6-6-6-6"],
  language: ["M12 21a9 9 0 100-18 9 9 0 000 18z", "M3 12h18", "M12 3a14 14 0 010 18 14 14 0 010-18z"],
  phone: ["M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 1.9.7 2.8a2 2 0 01-.5 2.1L8.1 9.9a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.8.7a2 2 0 011.7 2z"],
  edit: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"],
  pin: ["M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0116 0z", "M12 13a3 3 0 100-6 3 3 0 000 6z"],
  menu: ["M4 6h16", "M4 12h16", "M4 18h16"],
  close: ["M18 6L6 18", "M6 6l12 12"],
  eye: ["M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z", "M12 15a3 3 0 100-6 3 3 0 000 6z"],
};

export default function NavIcon({ name, className = "h-5 w-5" }: { name: keyof typeof PATHS | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`flex-shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {(PATHS[name] ?? []).map((d) => <path key={d} d={d} />)}
    </svg>
  );
}
