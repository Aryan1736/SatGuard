import { useEffect, useRef } from "react";

interface StarNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  warm: boolean;
  hasHalo: boolean;
}

const STAR_COUNT_DESKTOP = 68;
const STAR_COUNT_MOBILE = 32;
const LINK_RADIUS = 132;
const MAX_LINKS_PER_NODE = 2;
const MAX_SPEED = 0.11;

function seeded(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function createStars(width: number, height: number, count: number): StarNode[] {
  const stars: StarNode[] = [];
  for (let i = 0; i < count; i += 1) {
    const x = seeded(i + 1) * width;
    const y = seeded(i + 301) * height;
    const angle = seeded(i + 601) * Math.PI * 2;
    const speed = 0.03 + seeded(i + 901) * (MAX_SPEED - 0.03);
    const warm = seeded(i + 1201) > 0.86;
    const isHub = seeded(i + 1501) > 0.84;

    stars.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: isHub ? 1.7 + seeded(i + 1801) * 0.6 : 0.8 + seeded(i + 1801) * 0.7,
      alpha: isHub ? 0.5 + seeded(i + 2101) * 0.22 : 0.18 + seeded(i + 2101) * 0.24,
      warm,
      hasHalo: isHub,
    });
  }
  return stars;
}

export function StarfieldCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) {
      return;
    }

    const reducedMotionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    let isReducedMotion = reducedMotionQuery?.matches ?? false;
    let isVisible = true;
    let isTabVisible =
      typeof document === "undefined"
        ? true
        : document.visibilityState !== "hidden";
    let frameId = 0;
    let width = 0;
    let height = 0;
    let stars: StarNode[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width || window.innerWidth;
      height = rect.height || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = width < 640 ? STAR_COUNT_MOBILE : STAR_COUNT_DESKTOP;
      stars = createStars(width, height, count);
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      // Sparse, faint constellation filaments
      for (let i = 0; i < stars.length; i += 1) {
        const a = stars[i];
        let links = 0;
        for (let j = i + 1; j < stars.length; j += 1) {
          if (links >= MAX_LINKS_PER_NODE) break;
          const b = stars[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < LINK_RADIUS * LINK_RADIUS) {
            links += 1;
            const dist = Math.sqrt(distSq);
            const opacity = (1 - dist / LINK_RADIUS) * 0.095;
            ctx.strokeStyle =
              a.warm || b.warm
                ? `rgba(242, 92, 56, ${(opacity * 0.9).toFixed(3)})`
                : `rgba(244, 244, 246, ${opacity.toFixed(3)})`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // Subtle stars with restrained halos on hub points
      for (let i = 0; i < stars.length; i += 1) {
        const s = stars[i];
        const rgb = s.warm ? "255, 179, 138" : "244, 244, 246";

        if (s.hasHalo) {
          const halo = ctx.createRadialGradient(
            s.x,
            s.y,
            0,
            s.x,
            s.y,
            s.radius * 4
          );
          halo.addColorStop(0, `rgba(${rgb}, ${(s.alpha * 0.35).toFixed(2)})`);
          halo.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.radius * 4, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = `rgba(${rgb}, ${s.alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = () => {
      if (isReducedMotion || !isVisible || !isTabVisible) {
        frameId = 0;
        return;
      }
      for (let i = 0; i < stars.length; i += 1) {
        const s = stars[i];
        s.x += s.vx;
        s.y += s.vy;
        if (s.x < -8) s.x = width + 8;
        if (s.x > width + 8) s.x = -8;
        if (s.y < -8) s.y = height + 8;
        if (s.y > height + 8) s.y = -8;
      }
      draw();
      frameId = window.requestAnimationFrame(tick);
    };

    const startIfAllowed = () => {
      draw();
      if (!isReducedMotion && isVisible && isTabVisible && frameId === 0) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    const stop = () => {
      if (frameId !== 0) {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
      }
    };

    resize();
    startIfAllowed();

    const handleResize = () => {
      resize();
      draw();
    };

    const handleVisibility = () => {
      isTabVisible = document.visibilityState !== "hidden";
      if (isTabVisible) startIfAllowed();
      else stop();
    };

    const handleMotion = (e: MediaQueryListEvent) => {
      isReducedMotion = e.matches;
      if (isReducedMotion) {
        stop();
        draw();
      } else {
        startIfAllowed();
      }
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          isVisible = entries[0]?.isIntersecting ?? true;
          if (isVisible) startIfAllowed();
          else stop();
        },
        { threshold: 0.01 }
      );
      observer.observe(canvas);
    }

    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", handleVisibility);
    reducedMotionQuery?.addEventListener("change", handleMotion);

    return () => {
      stop();
      observer?.disconnect();
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibility);
      reducedMotionQuery?.removeEventListener("change", handleMotion);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="ts-starfield-canvas"
      aria-hidden="true"
    />
  );
}
