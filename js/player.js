// Reproductor de "programas de audio": una lista de ítems, cada uno con pasos
// (hablar, esperar, pausa para repetir). Pensado para el viaje: manos libres.
import * as tts from "./tts.js";
import { S, save, addXP } from "./store.js";
import { wordCount } from "./util.js";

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
async function esperar(ms, tok) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    if (tok !== P.token) return;
    await new Promise((r) => setTimeout(r, Math.min(200, fin - Date.now())));
  }
}

let ultimoTexto = "";
async function ejecutarPaso(st, tok) {
  if (tok !== P.token) return;
  if (st.t === "say") {
    P.paso = st.mostrar ?? st.text;
    avisar();
    ultimoTexto = st.text;
    await tts.decir(st.text, { lang: st.lang, rate: st.rate, hablante: st.hablante });
  } else if (st.t === "wait") {
    P.paso = st.mostrar ?? "";
    if (st.mostrar != null) avisar();
    await esperar(st.ms * S.cfg.pausa, tok);
  } else if (st.t === "shadow") {
    // pausa para repetir (murmurando) la última frase
    P.paso = "🗣️ Repetí: " + ultimoTexto;
    avisar();
    const ms = (1200 + wordCount(ultimoTexto) * 420 / S.cfg.rate) * S.cfg.pausa;
    await esperar(ms, tok);
  }
}

export function cargar(titulo, items) {
  pausar();
  P.titulo = titulo;
  P.items = items;
  P.idx = 0;
  P.paso = "";
  avisar();
}

export async function reproducir() {
  if (!P.items.length || P.sonando) return;
  P.sonando = true;
  const tok = ++P.token;
  pedirWakeLock();
  mediaSession(true);
  arrancarReloj();
  avisar();
  while (tok === P.token && P.idx < P.items.length) {
    const item = P.items[P.idx];
    if (S.cfg.mediaSession && "mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: item.titulo, artist: P.titulo });
    }
    avisar();
    for (const st of item.pasos) {
      if (tok !== P.token) return;
      await ejecutarPaso(st, tok);
    }
    if (tok !== P.token) return;
    item.alTerminar?.();
    P.idx++;
  }
  if (tok === P.token) {
    P.sonando = false;
    P.paso = "✅ ¡Terminaste!";
    soltarWakeLock();
    mediaSession(false);
    save();
    avisar();
  }
}

export function pausar() {
  if (!P.sonando) { tts.parar(); return; }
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

function saltarA(i) {
  const estaba = P.sonando;
  pausar();
  P.idx = Math.max(0, Math.min(P.items.length - 1, i));
  P.paso = "";
  avisar();
  if (estaba) reproducir();
}
export const siguiente = () => saltarA(P.idx + 1);
export const anterior = () => saltarA(P.idx - 1);
export const repetir = () => saltarA(P.idx);
