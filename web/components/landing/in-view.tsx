"use client";

import { useEffect, useRef, type HTMLAttributes } from "react";

export function InView(props: HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.dataset.inview = "false";
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      el.dataset.inview = "true";
      observer.disconnect();
    }, { rootMargin: "0px 0px -15% 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} {...props} />;
}
