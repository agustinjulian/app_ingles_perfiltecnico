// Sonidos sintetizados (sin archivos), vibración y confeti.
import { S } from "./store.js";

let ctx = null;
const ac = () => {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
};

function nota(freq, inicio, dur, { tipo = "sine", vol = 0.18, hasta = null } = {}) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + inicio;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = tipo;
  o.frequency.setValueAtTime(freq, t);
  if (hasta) o.frequency.exponentialRampToValueAtTime(hasta, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const activo = () => S.cfg.sonidos !== false;

export const sonido = {
  tap() { if (activo()) nota(520, 0, 0.05, { tipo: "triangle", vol: 0.08 }); },
  ok() {
    if (!activo()) return;
    nota(784, 0, 0.12, { tipo: "triangle" });
    nota(1175, 0.09, 0.22, { tipo: "triangle" });
  },
  mal() {
    if (!activo()) return;
    nota(196, 0, 0.18, { tipo: "square", vol: 0.07, hasta: 150 });
    nota(147, 0.12, 0.22, { tipo: "square", vol: 0.06, hasta: 110 });
  },
  combo(n) {
    if (!activo()) return;
    const base = 660 * Math.pow(1.06, Math.min(n, 12));
    [0, 4, 7, 12].forEach((s, i) => nota(base * Math.pow(2, s / 12), i * 0.06, 0.16, { tipo: "triangle", vol: 0.12 }));
  },
  fin() {
    if (!activo()) return;
    [[523, 0], [659, 0.12], [784, 0.24], [1047, 0.36]].forEach(([f, t]) => nota(f, t, 0.3, { tipo: "triangle", vol: 0.16 }));
    nota(1568, 0.5, 0.5, { tipo: "sine", vol: 0.1 });
  },
  subir() { if (activo()) nota(440, 0, 0.25, { tipo: "sine", vol: 0.1, hasta: 990 }); },
  contar() { if (activo()) nota(1400, 0, 0.03, { tipo: "sine", vol: 0.05 }); },
};

export const vibrar = (p) => { try { navigator.vibrate?.(p); } catch (e) { /* sin vibración */ } };

// Confeti en un canvas temporal.
export function confeti({ cantidad = 120, duracion = 2600 } = {}) {
  const cv = document.createElement("canvas");
  cv.className = "confeti";
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = innerWidth * dpr;
  cv.height = innerHeight * dpr;
  document.body.appendChild(cv);
  const g = cv.getContext("2d");
  g.scale(dpr, dpr);
  const colores = ["#a78bfa", "#2dd4bf", "#fbbf24", "#f472b6", "#38bdf8", "#4ade80"];
  const ps = Array.from({ length: cantidad }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 80,
    y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 13,
    vy: -Math.random() * 13 - 4,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    w: 6 + Math.random() * 6,
    h: 8 + Math.random() * 8,
    c: colores[(Math.random() * colores.length) | 0],
  }));
  const t0 = performance.now();
  const paso = (t) => {
    const k = (t - t0) / duracion;
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of ps) {
      p.vy += 0.32;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      g.save();
      g.globalAlpha = Math.max(0, 1 - k * k);
      g.translate(p.x, p.y);
      g.rotate(p.r);
      g.fillStyle = p.c;
      g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)));
      g.restore();
    }
    if (k < 1) requestAnimationFrame(paso);
    else cv.remove();
  };
  requestAnimationFrame(paso);
}

// Número que sube de a poco (para la XP al final de la lección).
export function contarHasta(el, hasta, ms = 900) {
  const t0 = performance.now();
  let ultimo = -1;
  const paso = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    const v = Math.round(hasta * (1 - Math.pow(1 - k, 3)));
    if (v !== ultimo) { el.textContent = v; if (v % 2 === 0) sonido.contar(); ultimo = v; }
    if (k < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}
