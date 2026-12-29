// All movement on the page is worked out here, so it can be tuned in one place.

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
/** Starts and ends gently: no sudden change in speed at either end. */
export const ease = (t) => { const x = clamp(t); return x * x * x * (x * (x * 6 - 15) + 10); };
/** 0 before a, 1 after b, eased in between. */
export const ramp = (a, b, v) => ease((v - a) / (b - a));
/** Item i of n starts a little after the one before. Every item ends by t = 1. */
export const stagger = (t, i, n, spread = 0.4) => clamp((t * (1 + spread) - (n > 1 ? i / (n - 1) : 0) * spread));

/** A value that chases its target like a soft spring, keeping its speed when the target moves. */
export class Glide {
  constructor(value = 0, seconds = 0.35) { this.value = value; this.speed = 0; this.seconds = seconds; }
  step(target, dt) {
    const w = 2 / this.seconds;
    const x = w * dt;
    const k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const gap = this.value - target;
    const pull = (this.speed + w * gap) * dt;
    this.speed = (this.speed - w * pull) * k;
    this.value = target + (gap + pull) * k;
    if (Math.abs(this.value - target) < 0.0003 && Math.abs(this.speed) < 0.0003) { this.value = target; this.speed = 0; return false; }
    return true;
  }
  jump(value) { this.value = value; this.speed = 0; }
}

/** A curve through every point, so the camera doesn't stop and restart at each one. */
export function curve(points, at) {
  const i = clamp(Math.floor(at), 0, points.length - 1);
  const t = at - i;
  const p = (k) => points[clamp(k, 0, points.length - 1)];
  const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  return b.map((_, k) => {
    // Flatten the curve at peaks and dips, so it never swings past a point.
    const slope = (l, m, r) => ((m - l) * (r - m) <= 0 ? 0 : (2 * (m - l) * (r - m)) / (r - l));
    const [s0, s1] = [slope(a[k], b[k], c[k]), slope(b[k], c[k], d[k])];
    const [t2, t3] = [t * t, t * t * t];
    return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * s0 + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * s1;
  });
}

/**
 * Switching between sales (0) and profit (1). Sales sink fully into the floor
 * before profit starts to rise, so the two never cross.
 */
export function swap(t, i, n) {
  const u = stagger(t, i, n, 0.5);
  return { sales: 1 - ease(u / 0.5), profit: ease((u - 0.5) / 0.5) };
}
