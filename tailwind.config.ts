import type { Config } from "tailwindcss";
import forms from "@tailwindcss/forms";

/** A channel token from src/app/tokens.css, usable with Tailwind's opacity suffix. */
const c = (name: string) => `oklch(var(--${name}) / <alpha-value>)`;

const accent = {
  50: c("accent-50"), 100: c("accent-100"), 200: c("accent-200"), 300: c("accent-300"), 400: c("accent-400"),
  500: c("accent-500"), 600: c("accent"), 700: c("accent-700"), 800: c("accent-800"), 900: c("accent-900"),
};

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    borderRadius: { none: "0", sm: "6px", DEFAULT: "8px", md: "9px", lg: "11px", xl: "14px", "2xl": "20px", "3xl": "28px", full: "9999px" },
    extend: {
      colors: {
        white: c("sheet"),
        black: c("ink"),
        gray: {
          50: c("well"), 100: c("rule"), 200: c("rule-2"), 300: c("rule-3"), 400: c("muted"),
          500: c("muted-2"), 600: c("ink-4"), 700: c("ink-3"), 800: c("ink-2"), 900: c("ink"),
        },
        // `blue` and `brand` are the app's accent.
        blue: accent,
        brand: { 50: accent[50], 100: accent[100], 500: accent[500], 600: accent[600], 700: c("ink"), 800: c("ink"), 900: c("ink") },
        apple: {
          bg: c("paper"), fill: c("fill"), separator: c("rule-3"),
          label: c("ink"), secondary: c("muted-2"), tertiary: c("muted"),
        },
        chart: { 1: "var(--chart-1)", 2: "var(--chart-2)", 3: "var(--chart-3)", 4: "var(--chart-4)" },
        // Status text one step darker than Tailwind's, to stay readable on the sheet.
        emerald: { 600: "oklch(47% 0.110 160 / <alpha-value>)", 700: "oklch(41% 0.095 160 / <alpha-value>)" },
        amber: { 600: "oklch(51% 0.120 62 / <alpha-value>)", 700: "oklch(44% 0.105 60 / <alpha-value>)" },
      },
      fontFamily: { sans: "var(--font-sans)", mono: "var(--font-sans)" /* figures: the same face with even digits, see .font-mono */ },
      fontSize: {
        xs: ["0.8125rem", "1.2rem"],
        sm: ["0.9063rem", "1.35rem"],
      },
      boxShadow: {
        sm: "0 1px 2px oklch(var(--ink) / 0.06), 0 0 0 1px oklch(var(--ink) / 0.05)",
        pill: "0 1px 3px oklch(var(--ink) / 0.14)",
        apple: "var(--shadow-card)",
        "apple-lg": "var(--shadow-float)",
      },
    },
  },
  plugins: [forms],
};

export default config;
