"use client";
import { useEffect, useRef } from "react";
import { mountLiquid } from "../glass/liquid";

// The glass that runs down the page. It lies over the videos and the code, and
// behind the words.
export default function Liquid() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let gone = false;
    let stop: (() => void) | undefined;
    const page = canvas.current!.parentElement!;
    mountLiquid(page, canvas.current!, () => gone)
      .then((s) => (stop = s))
      .catch(console.error); // the plain page stays
    return () => {
      gone = true;
      stop?.();
    };
  }, []);

  return <canvas className="liquid" ref={canvas} aria-hidden="true" />;
}
