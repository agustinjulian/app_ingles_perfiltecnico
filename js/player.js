// Reproductor de "programas de audio": una lista de ítems, cada uno con pasos
// (hablar, esperar, pausa para repetir). Pensado para el viaje: manos libres.
import * as tts from "./tts.js";
import { S, save, addXP } from "./store.js";
import { wordCount, plain, fmt } from "./util.js";

export const P = {
  titulo: "",
  items: [],
  idx: 0,
  paso: "",
  sonando: false,
  token: 0,
};

const oyentes = new Set();
export const alCambiar = (fn) => { oyentes.add(fn); return () => oyentes.delete(fn); };
const avisar = () => oyentes.forEach((fn) => { try { fn(P); } catch (e) { console.error(e); } });

// ---------- Mantener la pantalla encendida (la voz se corta con la pantalla apagada) ----------
let wakeLock = null;
async function pedirWakeLock() {
  try {
    if ("wakeLock" in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    }
  } catch (e) { /* sin permiso: seguimos igual */ }
}
function soltarWakeLock() {
  try { wakeLock?.release(); } catch (e) { /* nada */ }
  wakeLock = null;
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && P.sonando) pedirWakeLock();
});

// ---------- Controles con auriculares (Media Session + audio silencioso) ----------
let silencio = null;
function audioSilencioso() {
  if (silencio) return silencio;
  const sr = 8000, seg = 10, n = sr * seg;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, "data"); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  silencio = new Audio(URL.createObjectURL(new Blob([buf], { type: "audio/wav" })));
  silencio.loop = true;
  return silencio;
}
function mediaSession(activo) {
  if (!S.cfg.mediaSession || !("mediaSession" in navigator)) return;
  const a = audioSilencioso();
  if (activo) {
    a.play().catch(() => {});
    navigator.mediaSession.metadata = new MediaMetadata({ title: P.items[P.idx]?.titulo || P.titulo, artist: P.titulo, album: "Inglés + Backend" });
    navigator.mediaSession.setActionHandler("play", () => reproducir());
    navigator.mediaSession.setActionHandler("pause", () => pausar());
    navigator.mediaSession.setActionHandler("nexttrack", () => siguiente());
    navigator.mediaSession.setActionHandler("previoustrack", () => anterior());
    try {
      navigator.mediaSession.setActionHandler("seekbackward", () => mover(-10000));
      navigator.mediaSession.setActionHandler("seekforward", () => mover(10000));
    } catch (e) { /* no soportado */ }
    navigator.mediaSession.playbackState = "playing";
  } else {
    a.pause();
    navigator.mediaSession.playbackState = "paused";
  }
}

// ---------- XP por tiempo escuchado ----------
let reloj = null, segAcum = 0;
function arrancarReloj() {
  if (reloj) return;
  reloj = setInterval(() => {
    if (!P.sonando) return;
    S.audioSeg = (S.audioSeg || 0) + 1;
    segAcum++;
    if (segAcum >= 60) { segAcum = 0; addXP(1); } else if (S.audioSeg % 15 === 0) save();
  }, 1000);
}

// ---------- Reproducción ----------
// El programa se "aplana" en segmentos cortos (una oración o una pausa), cada uno con
// una duración estimada. Así se puede pausar y reanudar en la oración en la que estabas,
// y mover ±10 s aproximados (la voz se genera en el momento: no hay tiempos exactos).

const MS_POR_LETRA = 68; // ritmo aproximado de la voz a velocidad 1×

async function esperar(ms, tok) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    if (tok !== P.token) return;
    await new Promise((r) => setTimeout(r, Math.min(200, fin - Date.now())));
  }
}

function oraciones(texto) {
  const t = plain(texto);
  const partes = t.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [t];
  const out = [];
  for (const p of partes.map((x) => x.trim()).filter(Boolean)) {
    // juntar fragmentos muy cortos ("Ok." "Sure.") con el anterior
    if (out.length && (p.length < 12 || out[out.length - 1].length < 12)) out[out.length - 1] += " " + p;
    else out.push(p);
  }
  return out.length ? out : [t];
}

function aplanar(items) {
  const segs = [];
  let ultimo = "";
  items.forEach((item, idx) => {
    for (const st of item.pasos) {
      if (st.t === "say") {
        ultimo = st.text;
        const html = st.mostrar == null && /[`*\n]/.test(st.text) ? fmt(st.text).replace(/<br>(<pre)|(<\/pre>)<br>/g, "$1$2") : null;
        for (const frase of oraciones(st.text)) {
          const rate = (st.lang === "es" ? 1 : S.cfg.rate) * (st.rate || 1);
          segs.push({ item: idx, t: "say", text: frase, lang: st.lang, rate: st.rate, hablante: st.hablante, mostrar: st.mostrar ?? frase, html, dur: frase.length * MS_POR_LETRA / rate + 250 });
        }
      } else if (st.t === "wait") {
        segs.push({ item: idx, t: "wait", mostrar: st.mostrar, dur: st.ms * S.cfg.pausa });
      } else if (st.t === "shadow") {
        segs.push({ item: idx, t: "wait", mostrar: "🗣️ Repetí: " + ultimo, dur: (1200 + wordCount(ultimo) * 420 / S.cfg.rate) * S.cfg.pausa });
      }
    }
  });
  let acc = 0;
  for (const sg of segs) { sg.inicio = acc; acc += sg.dur; }
  return { segs, total: acc };
}

let SEGS = [], TOTAL = 0;
P.pos = 0;          // segmento actual
P.offset = 0;       // ms ya transcurridos dentro del segmento (para pausas)
let segInicio = 0;  // Date.now() en que arrancó el segmento actual (descontando offset)

const segActual = () => SEGS[Math.min(P.pos, SEGS.length - 1)];
function transcurridoSeg() {
  const sg = segActual();
  if (!sg) return 0;
  const ms = P.sonando ? Date.now() - segInicio : P.offset;
  return Math.max(0, Math.min(ms, sg.dur));
}
export function tiempo() {
  const sg = segActual();
  if (!sg) return { actual: 0, total: 0 };
  const actual = P.pos >= SEGS.length ? TOTAL : sg.inicio + transcurridoSeg();
  return { actual, total: TOTAL };
}
function irASegmento(pos, offset = 0) {
  P.pos = Math.max(0, Math.min(SEGS.length - 1, pos));
  const sg = SEGS[P.pos];
  // en una oración se arranca desde el principio; en una pausa se respeta lo transcurrido
  P.offset = sg && sg.t === "wait" ? Math.max(0, Math.min(offset, sg.dur - 1)) : 0;
  P.idx = sg ? sg.item : 0;
  P.paso = sg ? (sg.mostrar ?? "") : "";
  P.pasoHtml = sg?.html || null;
}

async function ejecutarSegmento(sg, tok) {
  segInicio = Date.now() - P.offset;
  P.idx = sg.item;
  P.paso = sg.mostrar ?? "";
  P.pasoHtml = sg.html || null;
  avisar();
  if (sg.t === "say") {
    await tts.decir(sg.text, { lang: sg.lang, rate: sg.rate, hablante: sg.hablante });
  } else {
    await esperar(sg.dur - P.offset, tok);
  }
}

export function cargar(titulo, items) {
  pausar();
  P.titulo = titulo;
  P.items = items;
  ({ segs: SEGS, total: TOTAL } = aplanar(items));
  irASegmento(0);
  P.paso = "";
  P.pasoHtml = null;
  avisar();
}

export async function reproducir() {
  if (!SEGS.length || P.sonando) return;
  if (P.pos >= SEGS.length - 1 && P.paso === "✅ ¡Terminaste!") irASegmento(0);
  P.sonando = true;
  const tok = ++P.token;
  pedirWakeLock();
  mediaSession(true);
  arrancarReloj();
  avisar();
  while (tok === P.token && P.pos < SEGS.length) {
    const sg = SEGS[P.pos];
    if (S.cfg.mediaSession && "mediaSession" in navigator && P.items[sg.item]) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: P.items[sg.item].titulo, artist: P.titulo });
    }
    await ejecutarSegmento(sg, tok);
    if (tok !== P.token) return;
    P.offset = 0;
    P.pos++;
  }
  if (tok === P.token) {
    P.sonando = false;
    P.pos = SEGS.length - 1;
    P.offset = SEGS[P.pos]?.dur || 0;
    P.paso = "✅ ¡Terminaste!";
    P.pasoHtml = null;
    soltarWakeLock();
    mediaSession(false);
    save();
    avisar();
  }
}

export function pausar() {
  if (!P.sonando) { tts.parar(); return; }
  // guardamos cuánto se escuchó del segmento: al reanudar, una pausa sigue donde estaba
  // y una oración se repite desde su comienzo (Android no puede pausar a mitad de frase)
  const sg = segActual();
  P.offset = sg && sg.t === "wait" ? Math.min(Date.now() - segInicio, sg.dur - 1) : 0;
  P.sonando = false;
  P.token++;
  tts.parar();
  soltarWakeLock();
  mediaSession(false);
  save();
  avisar();
}

export function alternar() {
  P.sonando ? pausar() : reproducir();
}

function saltar(pos, offset = 0) {
  const estaba = P.sonando;
  if (estaba) { P.sonando = false; P.token++; tts.parar(); }
  irASegmento(pos, offset);
  avisar();
  if (estaba) reproducir();
}

const primerSegDeItem = (i) => SEGS.findIndex((sg) => sg.item === i);

export function siguiente() {
  const i = segActual()?.item ?? 0;
  if (i + 1 >= P.items.length) return;
  saltar(primerSegDeItem(i + 1));
}

// ⏮: si ya pasaron más de 3 s de esta parte, vuelve a su comienzo; si no, va a la anterior.
export function anterior() {
  const i = segActual()?.item ?? 0;
  const inicioItem = SEGS[primerSegDeItem(i)]?.inicio ?? 0;
  const dentro = tiempo().actual - inicioItem;
  if (dentro > 3000 || i === 0) saltar(primerSegDeItem(i));
  else saltar(primerSegDeItem(i - 1));
}

// Al cambiar la velocidad, la frase en inglés que está sonando se repite con la velocidad nueva.
export function aplicarVelocidad() {
  const sg = segActual();
  if (P.sonando && sg && sg.t === "say" && sg.lang !== "es") saltar(P.pos);
}

export const repetir = () => saltar(primerSegDeItem(segActual()?.item ?? 0));

// ±10 s (aproximado)
export function mover(deltaMs) {
  if (!SEGS.length) return;
  const destino = Math.max(0, Math.min(TOTAL - 1, tiempo().actual + deltaMs));
  let pos = SEGS.findIndex((sg) => destino < sg.inicio + sg.dur);
  if (pos < 0) pos = SEGS.length - 1;
  // hacia atrás, si caemos en una oración, la escuchamos completa desde su comienzo
  saltar(pos, destino - SEGS[pos].inicio);
}
