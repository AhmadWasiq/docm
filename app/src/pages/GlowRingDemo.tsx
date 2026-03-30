import { useEffect, useRef } from "react";

const TWO_PI = Math.PI * 2;

const CONFIG = {
  // Ring
  circleRadius: 240,
  ringBaseWidth: 12,
  ringHighlightWidthBoost: 16,
  ringHighlightAngle: (250 * Math.PI) / 180, // stronger on lower-left
  ringHighlightSigma: 0.55, // sharpness of highlight
  hueStart: 300, // purple
  hueEnd: 60, // through cyan->green->orange
  hueOffset: 0.15, // rotate gradient around circle
  saturation: 90,
  lightness: 60,
  glow: 28,

  // Particles (spray on upper-right)
  particleCount: 380,
  particleMinSize: 0.7,
  particleMaxSize: 2.0,
  sprayCenterAngle: (32 * Math.PI) / 180,
  spraySpread: (28 * Math.PI) / 180,
  sprayOutwardSpeed: 0.14, // px per ms
  sprayTangential: 0.0006, // rad per ms
};

export default function GlowRingDemo() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d", { alpha: true })!;
    let width = 0;
    let height = 0;
    let centerX = 0;
    let centerY = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      centerX = width / 2;
      centerY = height / 2;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      (ctx as any).setTransform?.(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);
    }

    function rand(min: number, max: number) { return Math.random() * (max - min) + min; }

    function angleDelta(a: number, b: number) {
      let d = a - b;
      while (d > Math.PI) d -= TWO_PI;
      while (d < -Math.PI) d += TWO_PI;
      return d;
    }

    function hueForAngle(angle: number) {
      const t = ((angle / TWO_PI) + CONFIG.hueOffset + 1) % 1;
      const hue = CONFIG.hueStart + (CONFIG.hueEnd - CONFIG.hueStart) * t;
      return (hue + 360) % 360;
    }

    class Particle {
      angle: number;
      radius: number;
      size: number;
      speed: number;
      life: number;
      maxLife: number;
      constructor() {
        this.reset();
      }
      reset() {
        this.angle = CONFIG.sprayCenterAngle + rand(-CONFIG.spraySpread, CONFIG.spraySpread);
        this.radius = CONFIG.circleRadius + rand(-6, 18);
        this.size = rand(CONFIG.particleMinSize, CONFIG.particleMaxSize);
        this.speed = rand(0.5, 1.8) * CONFIG.sprayOutwardSpeed;
        this.life = 0;
        this.maxLife = rand(900, 2200);
      }
      update(dt: number) {
        this.life += dt;
        if (this.life > this.maxLife) this.reset();
        this.radius += this.speed * dt;
        this.angle += CONFIG.sprayTangential * dt;
        if (this.radius > CONFIG.circleRadius + 320) this.reset();
      }
      draw() {
        const hue = hueForAngle(this.angle);
        const alpha = 1 - Math.min(this.life / this.maxLife, 1);
        const x = centerX + Math.cos(this.angle) * this.radius;
        const y = centerY + Math.sin(this.angle) * this.radius;
        (ctx as any).shadowBlur = CONFIG.glow * 0.6;
        (ctx as any).shadowColor = `hsla(${hue}, ${CONFIG.saturation}%, ${CONFIG.lightness}%, ${alpha})`;
        ctx.fillStyle = `hsla(${hue}, ${CONFIG.saturation}%, ${CONFIG.lightness}%, ${alpha})`;
        ctx.beginPath();
        ctx.arc(x, y, this.size, 0, TWO_PI);
        ctx.fill();
      }
    }

    const particles = Array.from({ length: CONFIG.particleCount }, () => new Particle());

    function drawConicRing() {
      ctx.save();
      (ctx as any).globalCompositeOperation = "lighter";
      const steps = 360;
      const step = TWO_PI / steps;
      for (let i = 0; i < steps; i++) {
        const a = i * step;
        const hue = hueForAngle(a);
        const delta = angleDelta(a, CONFIG.ringHighlightAngle);
        const boost = CONFIG.ringHighlightWidthBoost * Math.exp(-(delta * delta) / (2 * CONFIG.ringHighlightSigma * CONFIG.ringHighlightSigma));
        const width = CONFIG.ringBaseWidth + boost;
        const color = `hsla(${hue}, ${CONFIG.saturation}%, ${CONFIG.lightness}%, 0.9)`;
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        (ctx as any).shadowBlur = CONFIG.glow + boost * 0.6;
        (ctx as any).shadowColor = color;
        ctx.beginPath();
        ctx.arc(centerX, centerY, CONFIG.circleRadius, a, a + step);
        ctx.stroke();
      }
      ctx.restore();
    }

    let lastTs = 0;
    function frame(ts: number) {
      if (!lastTs) lastTs = ts;
      const dt = ts - lastTs;
      lastTs = ts;
      // Solid black background (no fading)
      (ctx as any).globalCompositeOperation = "source-over";
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);

      drawConicRing();

      (ctx as any).globalCompositeOperation = "lighter";
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.update(dt);
        p.draw();
      }
      rafRef.current = requestAnimationFrame(frame);
    }

    function start() {
      resize();
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      rafRef.current = requestAnimationFrame(frame);
    }

    window.addEventListener("resize", resize);
    start();
    return () => {
      window.removeEventListener("resize", resize);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div className="min-h-screen bg-black text-gray-400">
      <div className="fixed inset-0">
        <canvas ref={canvasRef} className="w-full h-full" />
      </div>
      <div className="relative z-10 p-6">
        <div className="max-w-2xl">
          <h1 className="text-white text-2xl font-semibold mb-2">Glow Ring Demo</h1>
          <p className="text-gray-400">Animated neon particle ring rendered on Canvas.</p>
        </div>
      </div>
    </div>
  );
}


