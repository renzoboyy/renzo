"use client";
import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "../glass/motion";
import type { Project } from "../projects/data";

// A project's window, with its demo inside. The glass becomes its frame
// (app/glass/liquid.ts). The demo plays while it's on screen, unless it was paused by
// hand or reduced motion is on, and nothing is downloaded before then.
export default function Demo({
  name,
  video,
  children,
}: {
  name: string;
  video: NonNullable<Project["video"]>;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const held = useRef(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = ref.current!;
    held.current = reducedMotion();
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !held.current) el.play().catch(() => {});
        else el.pause();
      },
      { threshold: 0.35 },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const toggle = () => {
    const el = ref.current!;
    held.current = !el.paused;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };

  return (
    <div className="win" data-glass="window">
      <header>
        {children}
        <button
          type="button"
          onClick={toggle}
          className={playing ? "playing" : undefined}
          aria-label={`${playing ? "Pause" : "Play"} the ${name} demo`}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
            <path className="play" d="M8.5 5.8v12.4L18.5 12z" fill="currentColor" stroke="currentColor" strokeWidth="1.6" />
            <path className="pause" d="M8.5 6v12M15.5 6v12" stroke="currentColor" strokeWidth="2.4" />
          </svg>
        </button>
      </header>
      <video
        ref={ref}
        src={video.src}
        poster={video.poster}
        width={1920}
        height={1080}
        preload="none"
        muted
        loop
        playsInline
        aria-label={video.label}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
    </div>
  );
}
