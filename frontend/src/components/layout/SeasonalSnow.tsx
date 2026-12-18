import { useEffect, useRef } from 'react';

export function isSeasonalSnowActive(now = new Date()): boolean {
  // Active throughout December up to and including December 28.
  // Automatically hides after December 28 (Dec 29 onwards).
  return now.getMonth() === 11 && now.getDate() <= 28;
}

interface Snowflake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  speedX: number;
  opacity: number;
  phase: number;
}

export default function SeasonalSnow() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const active = isSeasonalSnowActive();

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const flakeCount = Math.min(85, Math.max(40, Math.floor(width / 18)));
    const flakes: Snowflake[] = Array.from({ length: flakeCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.4 + Math.random() * 2.8,
      speedY: 0.45 + Math.random() * 1.05,
      speedX: (Math.random() - 0.5) * 0.35,
      opacity: 0.35 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
    }));

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      for (const f of flakes) {
        f.phase += 0.015;
        f.y += f.speedY;
        f.x += f.speedX + Math.sin(f.phase) * 0.28;

        if (f.y > height + 6) {
          f.y = -6;
          f.x = Math.random() * width;
        }
        if (f.x > width + 6) f.x = -6;
        else if (f.x < -6) f.x = width + 6;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.opacity})`;
        ctx.shadowColor = 'rgba(186, 230, 253, 0.75)';
        ctx.shadowBlur = 4;
        ctx.fill();
      }

      animId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
    };
  }, [active]);

  if (!active) return null;

  return (
    <div
      className="fixed inset-0 pointer-events-none select-none overflow-hidden"
      style={{ zIndex: 9990 }}
      aria-hidden="true"
    >
      {/* Falling snow canvas */}
      <canvas ref={canvasRef} className="w-full h-full block" />

      {/* Four frosted ice corners */}
      <div
        className="absolute top-0 left-0 w-44 h-44"
        style={{
          background:
            'radial-gradient(circle at 0% 0%, rgba(224,242,254,0.68) 0%, rgba(186,230,253,0.28) 38%, rgba(255,255,255,0) 72%)',
        }}
      />
      <div
        className="absolute top-0 right-0 w-44 h-44"
        style={{
          background:
            'radial-gradient(circle at 100% 0%, rgba(224,242,254,0.68) 0%, rgba(186,230,253,0.28) 38%, rgba(255,255,255,0) 72%)',
        }}
      />
      <div
        className="absolute bottom-0 left-0 w-52 h-52"
        style={{
          background:
            'radial-gradient(circle at 0% 100%, rgba(224,242,254,0.75) 0%, rgba(186,230,253,0.34) 42%, rgba(255,255,255,0) 75%)',
        }}
      />
      <div
        className="absolute bottom-0 right-0 w-52 h-52"
        style={{
          background:
            'radial-gradient(circle at 100% 100%, rgba(224,242,254,0.75) 0%, rgba(186,230,253,0.34) 42%, rgba(255,255,255,0) 75%)',
        }}
      />

      {/* Top corner subtle icicles */}
      <svg
        className="absolute top-0 left-0 w-36 h-14 opacity-75"
        viewBox="0 0 144 56"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M0 0 H144 L132 10 L122 3 L112 18 L100 4 L88 24 L76 6 L64 30 L50 8 L38 36 L26 10 L14 44 L4 14 L0 52 Z"
          fill="url(#iceCornerL)"
        />
        <defs>
          <linearGradient id="iceCornerL" x1="0" y1="0" x2="0" y2="52" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" stopOpacity="0.9" />
            <stop offset="1" stopColor="#BAE6FD" stopOpacity="0.35" />
          </linearGradient>
        </defs>
      </svg>

      <svg
        className="absolute top-0 right-0 w-36 h-14 opacity-75"
        viewBox="0 0 144 56"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M144 0 H0 L12 10 L22 3 L32 18 L44 4 L56 24 L68 6 L80 30 L94 8 L106 36 L118 10 L130 44 L140 14 L144 52 Z"
          fill="url(#iceCornerR)"
        />
        <defs>
          <linearGradient id="iceCornerR" x1="144" y1="0" x2="144" y2="52" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" stopOpacity="0.9" />
            <stop offset="1" stopColor="#BAE6FD" stopOpacity="0.35" />
          </linearGradient>
        </defs>
      </svg>

      {/* Bottom snow & ice layer */}
      <svg
        className="absolute bottom-0 left-0 w-full h-11"
        viewBox="0 0 1440 44"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M0 24 C120 10, 240 32, 380 18 C520 4, 660 28, 820 16 C980 4, 1140 30, 1290 15 C1360 8, 1410 18, 1440 22 L1440 44 L0 44 Z"
          fill="url(#iceBottomBack)"
        />
        <path
          d="M0 30 C160 18, 300 36, 480 24 C660 12, 820 34, 1000 22 C1180 10, 1320 32, 1440 26 L1440 44 L0 44 Z"
          fill="url(#iceBottomFront)"
        />
        <defs>
          <linearGradient id="iceBottomBack" x1="0" y1="8" x2="0" y2="44" gradientUnits="userSpaceOnUse">
            <stop stopColor="#E0F2FE" stopOpacity="0.72" />
            <stop offset="1" stopColor="#BAE6FD" stopOpacity="0.48" />
          </linearGradient>
          <linearGradient id="iceBottomFront" x1="0" y1="16" x2="0" y2="44" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" stopOpacity="0.88" />
            <stop offset="1" stopColor="#E0F2FE" stopOpacity="0.78" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}
