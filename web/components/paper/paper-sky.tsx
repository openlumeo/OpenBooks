"use client";
import { useEffect, useRef } from "react";
import { mountWordmark, stillPaths } from "./pixel-memory";

export function Wordmark() {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (button.current) return mountWordmark(button.current);
  }, []);
  return (
    <button type="button" ref={button} className="paper-word" aria-label="Open Books — scatter the pixels">
      <canvas aria-hidden="true" />
      <svg viewBox="0 0 252 45" aria-hidden="true" shapeRendering="crispEdges">
        {stillPaths.map(({ fill, d }) => (
          <path key={fill} fill={"var(" + fill + ")"} d={d} />
        ))}
      </svg>
    </button>
  );
}
