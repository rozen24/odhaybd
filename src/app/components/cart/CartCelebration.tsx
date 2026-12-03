"use client";

import { useEffect } from "react";
import { useStore } from "../../contexts/StoreContext";

// Same palette as the screenshot: bright pieces plus a few pale ones
const COLORS = [
  "#2f6bff", // blue
  "#e8203a", // red
  "#ffd400", // yellow
  "#6fd05a", // green
  "#7c4dff", // purple
  "#ff8ac0", // pink
  "#ff8a1f", // orange
  "#8fd3f4", // light blue
  "#b7a6ff", // soft purple
  "#ffc2cb", // soft pink
];

// Seeded generator: varied looking, but identical on every render
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const rand = seeded(23);

const SPREAD_MS = 6000; // pieces start falling gradually over 6 seconds

const pieces = Array.from({ length: 440 }, (_, i) => {
  const isSquare = rand() > 0.5;
  const w = 12 + Math.round(rand() * 12); // 12-24px
  const h = isSquare ? w : 9 + Math.round(rand() * 9); // 9-18px
  const dir = rand() > 0.5 ? 1 : -1;
  return {
    id: i,
    left: `${(rand() * 100).toFixed(2)}%`,
    delay: `${Math.round(rand() * SPREAD_MS)}ms`,
    fall: `${2200 + Math.round(rand() * 1400)}ms`, // 2.2-3.6s per piece (fast)
    sway: `${Math.round(12 + rand() * 30)}px`,
    swayDur: `${700 + Math.round(rand() * 700)}ms`,
    tilt: `${dir * Math.round(30 + rand() * 60)}deg`,
    flipX: `${Math.round(60 + rand() * 160)}deg`,
    flipY: `${Math.round(60 + rand() * 160)}deg`,
    turnDur: `${600 + Math.round(rand() * 800)}ms`,
    width: w,
    height: h,
    color: COLORS[Math.floor(rand() * COLORS.length)],
  };
});

export function CartCelebration() {
  const { cartCelebration, dismissCartCelebration } = useStore();

  useEffect(() => {
    if (!cartCelebration) return;
    // last piece starts at 3.5s and takes up to 11s to fall
    const timer = window.setTimeout(dismissCartCelebration, 10000);
    return () => window.clearTimeout(timer);
  }, [cartCelebration, dismissCartCelebration]);

  if (!cartCelebration) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[100] overflow-hidden"
      role="status"
      aria-live="polite"
    >
      <span className="sr-only">Added to cart: {cartCelebration.title}</span>

      <style>{`
        @keyframes cf-fall {
          0%   { transform: translate3d(0, -12vh, 0); opacity: 0; }
          5%   { opacity: 1; }
          93%  { opacity: 1; }
          100% { transform: translate3d(0, 112vh, 0); opacity: 0; }
        }
        @keyframes cf-sway {
          0%   { transform: translateX(calc(var(--sway) * -1)); }
          100% { transform: translateX(var(--sway)); }
        }
        @keyframes cf-turn {
          0%   { transform: perspective(500px) rotateZ(calc(var(--tilt) * -1)) rotateX(0deg) rotateY(0deg); }
          100% { transform: perspective(500px) rotateZ(var(--tilt)) rotateX(var(--flipX)) rotateY(var(--flipY)); }
        }
        @media (prefers-reduced-motion: reduce) {
          .cf-piece { display: none !important; }
        }
      `}</style>

      {pieces.map((p) => (
        <div
          key={p.id}
          className="cf-piece absolute top-0"
          style={
            {
              left: p.left,
              opacity: 0,
              animation: `cf-fall ${p.fall} linear ${p.delay} both`,
            } as React.CSSProperties
          }
        >
          <div
            style={
              {
                ["--sway" as string]: p.sway,
                animation: `cf-sway ${p.swayDur} ease-in-out ${p.delay} infinite alternate both`,
              } as React.CSSProperties
            }
          >
            <div
              style={
                {
                  width: p.width,
                  height: p.height,
                  backgroundColor: p.color,
                  ["--tilt" as string]: p.tilt,
                  ["--flipX" as string]: p.flipX,
                  ["--flipY" as string]: p.flipY,
                  animation: `cf-turn ${p.turnDur} ease-in-out ${p.delay} infinite alternate both`,
                } as React.CSSProperties
              }
            />
          </div>
        </div>
      ))}
    </div>
  );
}