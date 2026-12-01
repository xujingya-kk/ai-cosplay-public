"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const DESIGN_WIDTH = 1760;
const DESIGN_HEIGHT = 1240;

export default function StoryHallCanvas({ children }: { children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const resize = () => {
      setScale(Math.min(element.clientWidth / DESIGN_WIDTH, element.clientHeight / DESIGN_HEIGHT));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div ref={viewport} className="story-hall-viewport">
    <section className="game-clean-hall story-hall-canvas" aria-label="游戏故事厅"
      style={{ width: DESIGN_WIDTH, height: DESIGN_HEIGHT, visibility: scale === null ? "hidden" : "visible", transform: `translate(-50%, -50%) scale(${scale ?? 1})` }}>
      {children}
    </section>
  </div>;
}
