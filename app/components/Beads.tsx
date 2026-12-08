"use client";
import { useRef } from "react";
import { reducedMotion } from "../glass/motion";

const REACH = 80;

// The calendar's beads swell around the pointer, like the glass
export default function Beads({ label, weeks, children }: { label: string; weeks: number; children: React.ReactNode }) {
  const grid = useRef<HTMLDivElement>(null);
  const centres = useRef<{ bead: HTMLElement; x: number; y: number }[]>([]);

  const measure = () => {
    centres.current = reducedMotion()
      ? []
      : Array.from(grid.current!.children as HTMLCollectionOf<HTMLElement>, (bead) => ({
          bead,
          x: bead.offsetLeft + bead.offsetWidth / 2,
          y: bead.offsetTop + bead.offsetHeight / 2,
        }));
  };
  const swell = (e: React.PointerEvent) => {
    const box = grid.current!.getBoundingClientRect();
    for (const { bead, x, y } of centres.current) {
      const far = Math.hypot(x - e.clientX + box.left, y - e.clientY + box.top);
      bead.style.setProperty("--s", far < REACH ? String(1 + 0.75 * (1 - far / REACH) ** 1.5) : "1");
    }
  };
  const settle = () => centres.current.forEach(({ bead }) => bead.style.removeProperty("--s"));

  return (
    <div
      className="calendar"
      role="img"
      aria-label={label}
      ref={grid}
      style={{ "--weeks": weeks } as React.CSSProperties}
      onPointerEnter={measure}
      onPointerMove={swell}
      onPointerLeave={settle}
    >
      {children}
    </div>
  );
}
