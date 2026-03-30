// Glow Ring Demo (isolated, no app deps)
// Access at /demo/glow-ring.html after deploy.

(function () {
  "use strict";

  const TWO_PI = Math.PI * 2;

  const CONFIG = {
    particleCount: 520,
    circleRadius: 280,
    radialJitter: 36,
    particleMinSize: 0.6,
    particleMaxSize: 1.8,
    baseHue: 180, // starting hue
    hueRange: 240, // sweep range around the ring
    saturation: 90,
    lightness: 60,
    glow: 18,
    rotationSpeed: 0.0028, // radians/ms base
    backgroundFadeAlpha: 0.08, // trail persistence (0..1)
  };

  const canvas = document.getElementById("glowCanvas");
  /** @type {CanvasRenderingContext2D} */
  const ctx = canvas.getContext("2d", { alpha: true });

  let width = 0;
  let height = 0;
  let centerX = 0;
  let centerY = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  function resize() {
    const { innerWidth, innerHeight } = window;
    width = innerWidth;
    height = innerHeight;
    centerX = width / 2;
    centerY = height / 2;

    // Handle high-DPI
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
  }

  window.addEventListener("resize", resize);
  resize();

  function rand(min, max) { return Math.random() * (max - min) + min; }

  class Particle {
    constructor(index) {
      this.index = index;
      this.angle = Math.random() * TWO_PI;
      this.angularVelocity = (Math.random() * 0.6 + 0.4) * CONFIG.rotationSpeed * (Math.random() < 0.5 ? -1 : 1);
      this.radialOffset = rand(-CONFIG.radialJitter, CONFIG.radialJitter);
      this.size = rand(CONFIG.particleMinSize, CONFIG.particleMaxSize);
      this.twist = rand(-0.0012, 0.0012);
      this.noiseSeed = Math.random() * 1000;
    }

    update(dt) {
      this.angle += this.angularVelocity * dt;
      this.radialOffset += Math.sin((this.noiseSeed + this.angle) * 2.0) * 0.02 * CONFIG.radialJitter;
    }

    draw() {
      const r = CONFIG.circleRadius + this.radialOffset;
      const x = centerX + Math.cos(this.angle) * r;
      const y = centerY + Math.sin(this.angle) * r;

      // Map angle (0..TAU) to hue sweep
      const t = (this.angle % TWO_PI + TWO_PI) / TWO_PI;
      const hue = (CONFIG.baseHue + t * CONFIG.hueRange) % 360;
      const color = `hsla(${hue}, ${CONFIG.saturation}%, ${CONFIG.lightness}%, 1)`;

      ctx.shadowBlur = CONFIG.glow;
      ctx.shadowColor = color;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, this.size, 0, TWO_PI);
      ctx.fill();
    }
  }

  const particles = Array.from({ length: CONFIG.particleCount }, (_, i) => new Particle(i));

  function drawBaseRing() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const grad = ctx.createLinearGradient(centerX - CONFIG.circleRadius, 0, centerX + CONFIG.circleRadius, 0);
    grad.addColorStop(0, `hsla(${CONFIG.baseHue}, ${CONFIG.saturation}%, ${CONFIG.lightness}%, .05)`);
    grad.addColorStop(1, `hsla(${(CONFIG.baseHue + CONFIG.hueRange) % 360}, ${CONFIG.saturation}%, ${CONFIG.lightness}%, .05)`);
    ctx.lineWidth = 2;
    ctx.strokeStyle = grad;
    ctx.shadowColor = `hsla(${CONFIG.baseHue}, ${CONFIG.saturation}%, ${CONFIG.lightness}%, .6)`;
    ctx.shadowBlur = CONFIG.glow * 1.5;
    ctx.beginPath();
    ctx.arc(centerX, centerY, CONFIG.circleRadius, 0, TWO_PI);
    ctx.stroke();
    ctx.restore();
  }

  let lastTs = 0;
  function frame(ts) {
    if (!lastTs) lastTs = ts;
    const dt = ts - lastTs;
    lastTs = ts;

    // Slight fade for trailing effect
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = `rgba(0, 0, 0, ${CONFIG.backgroundFadeAlpha})`;
    ctx.fillRect(0, 0, width, height);

    drawBaseRing();

    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.update(dt);
      p.draw();
    }

    requestAnimationFrame(frame);
  }

  // Initial fill
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);
  requestAnimationFrame(frame);
})();


