import { useEffect, useRef } from 'react';

function isSeasonalSnowActive(now = new Date()): boolean {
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
  tint: 'sky' | 'ice' | 'frost';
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

    const tints: Snowflake['tint'][] = ['sky', 'ice', 'frost'];
    const flakeCount = Math.min(95, Math.max(45, Math.floor(width / 16)));
    const flakes: Snowflake[] = Array.from({ length: flakeCount }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.8 + Math.random() * 3.0,
      speedY: 0.5 + Math.random() * 1.1,
      speedX: (Math.random() - 0.5) * 0.35,
      opacity: 0.55 + Math.random() * 0.4,
      phase: Math.random() * Math.PI * 2,
      tint: tints[i % tints.length],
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

        const fill =
          f.tint === 'sky'
            ? `rgba(56, 189, 248, ${f.opacity})`
            : f.tint === 'ice'
            ? `rgba(125, 211, 252, ${f.opacity})`
            : `rgba(186, 230, 253, ${Math.min(0.95, f.opacity + 0.1)})`;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.strokeStyle = `rgba(14, 165, 233, ${f.opacity * 0.45})`;
        ctx.lineWidth = 0.7;
        ctx.shadowColor = 'rgba(14, 165, 233, 0.35)';
        ctx.shadowBlur = 4;
        ctx.fill();
        ctx.stroke();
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

      {/* Four frosted glacier-blue ice corners */}
      <div
        className="absolute top-0 left-0 w-48 h-48"
        style={{
          background:
            'radial-gradient(circle at 0% 0%, rgba(56,189,248,0.34) 0%, rgba(125,211,252,0.20) 38%, rgba(224,242,254,0) 74%)',
        }}
      />
      <div
        className="absolute top-0 right-0 w-48 h-48"
        style={{
          background:
            'radial-gradient(circle at 100% 0%, rgba(56,189,248,0.34) 0%, rgba(125,211,252,0.20) 38%, rgba(224,242,254,0) 74%)',
        }}
      />
      <div
        className="absolute bottom-0 left-0 w-56 h-56"
        style={{
          background:
            'radial-gradient(circle at 0% 100%, rgba(56,189,248,0.38) 0%, rgba(125,211,252,0.24) 42%, rgba(224,242,254,0) 76%)',
        }}
      />
      <div
        className="absolute bottom-0 right-0 w-56 h-56"
        style={{
          background:
            'radial-gradient(circle at 100% 100%, rgba(56,189,248,0.38) 0%, rgba(125,211,252,0.24) 42%, rgba(224,242,254,0) 76%)',
        }}
      />

      {/* Top corner icicles */}
      <svg
        className="absolute top-0 left-0 w-40 h-16"
        viewBox="0 0 160 64"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M0 0 H160 L146 11 L136 4 L124 20 L110 5 L98 28 L84 8 L70 36 L56 10 L42 42 L28 12 L16 50 L4 16 L0 58 Z"
          fill="url(#iceCornerL)"
          stroke="#38BDF8"
          strokeOpacity="0.45"
          strokeWidth="0.9"
        />
        <defs>
          <linearGradient id="iceCornerL" x1="0" y1="0" x2="0" y2="58" gradientUnits="userSpaceOnUse">
            <stop stopColor="#E0F2FE" stopOpacity="0.92" />
            <stop offset="1" stopColor="#38BDF8" stopOpacity="0.45" />
          </linearGradient>
        </defs>
      </svg>

      <svg
        className="absolute top-0 right-0 w-40 h-16"
        viewBox="0 0 160 64"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M160 0 H0 L14 11 L24 4 L36 20 L50 5 L62 28 L76 8 L90 36 L104 10 L118 42 L132 12 L144 50 L156 16 L160 58 Z"
          fill="url(#iceCornerR)"
          stroke="#38BDF8"
          strokeOpacity="0.45"
          strokeWidth="0.9"
        />
        <defs>
          <linearGradient id="iceCornerR" x1="160" y1="0" x2="160" y2="58" gradientUnits="userSpaceOnUse">
            <stop stopColor="#E0F2FE" stopOpacity="0.92" />
            <stop offset="1" stopColor="#38BDF8" stopOpacity="0.45" />
          </linearGradient>
        </defs>
      </svg>

      {/* Bottom snow & ice drift layer */}
      <svg
        className="absolute bottom-0 left-0 w-full h-12"
        viewBox="0 0 1440 48"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M0 24 C120 10, 240 32, 380 18 C520 4, 660 28, 820 16 C980 4, 1140 30, 1290 15 C1360 8, 1410 18, 1440 22 L1440 48 L0 48 Z"
          fill="url(#iceBottomBack)"
          stroke="#38BDF8"
          strokeOpacity="0.45"
          strokeWidth="1.2"
        />
        <path
          d="M0 32 C160 19, 300 37, 480 25 C660 13, 820 35, 1000 23 C1180 11, 1320 33, 1440 27 L1440 48 L0 48 Z"
          fill="url(#iceBottomFront)"
          stroke="#7DD3FC"
          strokeOpacity="0.65"
          strokeWidth="1"
        />
        <defs>
          <linearGradient id="iceBottomBack" x1="0" y1="8" x2="0" y2="48" gradientUnits="userSpaceOnUse">
            <stop stopColor="#BAE6FD" stopOpacity="0.72" />
            <stop offset="1" stopColor="#38BDF8" stopOpacity="0.52" />
          </linearGradient>
          <linearGradient id="iceBottomFront" x1="0" y1="16" x2="0" y2="48" gradientUnits="userSpaceOnUse">
            <stop stopColor="#F0F9FF" stopOpacity="0.92" />
            <stop offset="1" stopColor="#7DD3FC" stopOpacity="0.75" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}
