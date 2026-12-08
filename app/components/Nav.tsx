"use client";
import { useEffect, useRef, useState } from "react";
import { links } from "../links";

const places = [
  { id: "top", name: "Renz" },
  { id: "projects", name: "Projects" },
  { id: "skills", name: "Skills" },
  { id: "contact", name: "Contact" },
];

// The menu bar. A pill marks the section being read.
export default function Nav() {
  const nav = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState(0);
  const [pill, setPill] = useState<{ x: number; width: number } | null>(null);

  useEffect(() => {
    const spot = () => {
      let at = 0;
      places.forEach(({ id }, i) => {
        if (document.getElementById(id)!.getBoundingClientRect().top < innerHeight * 0.45) at = i;
      });
      if (scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 4) at = places.length - 1;
      setCurrent(at);
    };
    spot();
    addEventListener("scroll", spot, { passive: true });
    addEventListener("resize", spot);
    return () => {
      removeEventListener("scroll", spot);
      removeEventListener("resize", spot);
    };
  }, []);

  useEffect(() => {
    const link = nav.current!.querySelectorAll("a")[current];
    const place = () => setPill({ x: link.offsetLeft, width: link.offsetWidth });
    const sized = new ResizeObserver(place); // also when the font arrives
    sized.observe(link);
    return () => sized.disconnect();
  }, [current]);

  return (
    <nav className="bar" aria-label="Primary" ref={nav}>
      {pill && <span className="pill" style={{ width: pill.width, transform: `translateX(${pill.x}px)` }} />}
      {places.map(({ id, name }, i) => (
        <a key={id} href={`#${id}`} className={id} aria-current={i === current ? "true" : undefined}>
          {name}
        </a>
      ))}
      <a className="resume" href={links.resume} target="_blank">
        Open resume
      </a>
    </nav>
  );
}
