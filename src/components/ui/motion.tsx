"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const COUNT_MS = 800;

/**
 * A figure that counts up to its value ("5,477", "90.34%", "₹3,920") when it
 * appears or changes. It always ends on exactly the text it was given; text
 * without a number is shown as it is.
 */
export function CountUp({ text }: { text: string | number }) {
  const target = String(text);
  const [shown, setShown] = useState(target);
  const last = useRef(0);

  useLayoutEffect(() => {
    const m = target.match(/^(\D*?)(-?[\d,]+(?:\.\d+)?)(\D*)$/);
    const to = m ? Number(m[2].replace(/,/g, "")) : NaN;
    if (!m || !Number.isFinite(to) || to === last.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (Number.isFinite(to)) last.current = to;
      setShown(target);
      return;
    }
    const from = last.current;
    const decimals = m[2].split(".")[1]?.length ?? 0;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / COUNT_MS));
      if (p === 1) return finish();
      const value = from + (to - from) * (1 - (1 - p) ** 4);
      setShown(m[1] + value.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + m[3]);
      frame = requestAnimationFrame(step);
    };
    const finish = () => {
      cancelAnimationFrame(frame);
      last.current = to;
      setShown(target);
    };
    step(start);
    // Frames stop in a background tab and while printing: the true figure is set regardless.
    const timer = window.setTimeout(finish, COUNT_MS + 100);
    window.addEventListener("beforeprint", finish);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener("beforeprint", finish);
    };
  }, [target]);

  return <>{shown}</>;
}

/**
 * The highlight that slides to the chosen item of a row of buttons or links.
 * Put `ref` on the row (position: relative), mark the chosen child with
 * data-on="true" and render `<span style={style}>` inside the row.
 */
export function useSlidingPill<T extends HTMLElement>(active: string) {
  const ref = useRef<T>(null);
  const [style, setStyle] = useState<CSSProperties>({ opacity: 0 });
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const measure = () => {
      const on = row.querySelector<HTMLElement>('[data-on="true"]');
      setStyle(on && on.offsetWidth > 0
        ? { width: on.offsetWidth, height: on.offsetHeight, transform: `translate(${on.offsetLeft}px, ${on.offsetTop}px)` }
        : { opacity: 0 });
    };
    measure();
    // Labels change width with the language and once the font has loaded.
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    row.querySelectorAll("[data-on]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [active]);
  return { ref, style };
}

/** A row of choices with one picked, the pick marked by a sliding white pill. */
export function Segmented<T extends string>({ value, onChange, options, className }: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode; title?: string }[];
  className?: string;
}) {
  const { ref, style } = useSlidingPill<HTMLDivElement>(`${value}|${options.length}`);
  return (
    <div ref={ref} className={cn("relative flex w-fit flex-wrap gap-0.5 rounded-full bg-apple-fill p-1", className)}>
      <span aria-hidden className="slide-pill rounded-full bg-white shadow-pill" style={style} />
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" onClick={() => onChange(o.value)} data-on={on} aria-pressed={on} title={o.title}
            className={cn(
              "relative min-h-[2rem] whitespace-nowrap rounded-full px-3.5 text-xs font-medium transition-colors",
              on ? "text-blue-700" : "text-apple-secondary hover:text-apple-label"
            )}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Mounts its content when it is scrolled to, so a chart draws itself while it is being looked at. */
export function WhenSeen({ height, children }: { height: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return;
    const show = () => setSeen(true);
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && show(), { threshold: 0.25 });
    observer.observe(ref.current);
    window.addEventListener("beforeprint", show);
    return () => {
      observer.disconnect();
      window.removeEventListener("beforeprint", show);
    };
  }, [seen]);
  return <div ref={ref} style={{ minHeight: height }}>{seen && children}</div>;
}

/** A share drawn as a ring that fills to it (a share over 100% fills the whole ring). */
export function Ring({ parts, children }: { parts: { key: string; share: number; className: string }[]; children: ReactNode }) {
  const r = 52;
  const around = 2 * Math.PI * r;
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    // Set after the empty ring has been painted, so that filling it is a transition.
    const timer = window.setTimeout(() => setDrawn(true), 60);
    return () => window.clearTimeout(timer);
  }, []);
  let before = 0;
  return (
    <div className="relative h-44 w-44 flex-shrink-0">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" fill="none" strokeWidth={11} aria-hidden>
        <circle cx={60} cy={60} r={r} className="stroke-blue-100" />
        {parts.map((p) => {
          const start = Math.min(1, before);
          const length = Math.max(0, Math.min(1, before + p.share) - start);
          before += p.share;
          return length > 0 && (
            <circle key={p.key} cx={60} cy={60} r={r} className={cn("ring-part", p.className)}
              strokeDasharray={`${drawn ? length * around : 0} ${around}`} strokeDashoffset={-start * around} />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
