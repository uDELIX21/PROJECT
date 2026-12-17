import React, { useEffect, useRef, useState } from "react";

export interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  /** Delay in milliseconds before starting the reveal transition (default 0, capped at 400ms). */
  delay?: number;
  /** Transition duration in milliseconds (default 520ms). */
  duration?: number;
  /** Initial vertical offset in pixels when variant is "up" (default 18px). */
  y?: number;
  /** "up" slides gently upward + fades; "fade" fades in place (ideal for maps/charts/floating items). */
  variant?: "up" | "fade";
  /** IntersectionObserver threshold (default 0.05). */
  threshold?: number;
  as?: "div" | "section" | "article";
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const ScrollReveal: React.FC<ScrollRevealProps> = ({
  children,
  className = "",
  delay = 0,
  duration = 520,
  y = 18,
  variant = "up",
  threshold = 0.05,
  as = "div",
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    if (prefersReducedMotion()) return true;
    if (typeof IntersectionObserver === "undefined") return true;
    return false;
  });
  const [settled, setSettled] = useState<boolean>(visible);

  useEffect(() => {
    if (visible) return;
    const el = ref.current;
    if (!el) {
      setVisible(true);
      setSettled(true);
      return;
    }

    // Immediately reveal if already inside or above the initial viewport
    const rect = el.getBoundingClientRect();
    if (rect.top <= window.innerHeight * 0.96) {
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top <= window.innerHeight) {
            setVisible(true);
            observer.unobserve(entry.target);
          }
        }
      },
      {
        threshold,
        rootMargin: "0px 0px -24px 0px",
      }
    );

    observer.observe(el);

    // Safety fallback: never leave dynamically mounted content permanently hidden
    const fallbackTimer = window.setTimeout(() => {
      const currentRect = el.getBoundingClientRect();
      if (currentRect.top <= window.innerHeight * 1.15) {
        setVisible(true);
        observer.unobserve(el);
      }
    }, 1100);

    return () => {
      window.clearTimeout(fallbackTimer);
      observer.disconnect();
    };
  }, [visible, threshold]);

  const clampedDelay = Math.min(Math.max(delay, 0), 400);
  const offset = variant === "up" ? y : 0;

  const style: React.CSSProperties = settled
    ? {}
    : {
        opacity: visible ? 1 : 0,
        transform: visible ? "translate3d(0, 0, 0)" : `translate3d(0, ${offset}px, 0)`,
        transitionProperty: "opacity, transform",
        transitionDuration: `${duration}ms`,
        transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
        transitionDelay: `${clampedDelay}ms`,
        willChange: visible ? "auto" : "opacity, transform",
      };

  const Component = as;

  return (
    <Component
      ref={ref as any}
      style={style}
      onTransitionEnd={(e) => {
        if (e.target === ref.current && visible && !settled) {
          setSettled(true);
        }
      }}
      className={className}
    >
      {children}
    </Component>
  );
};
