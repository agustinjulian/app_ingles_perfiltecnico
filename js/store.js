// Estado de la app, guardado en el celular (localStorage).
import { dayStr, addDays, startOfDay } from "./util.js";

const KEY = "aip-state-v1";

const DEFAULTS = () => ({
  v: 1,
  creado: Date.now(),
  nivel: 1,
  xp: 0,
  xpDia: {},            // { "2026-12-09": 120 }
  racha: { n: 0, ultimo: null },
  srs: {},              // { id: { reps, ease, ivl, due, lapses } }
  nuevosDia: {},        // { "2026-12-09": { frases: 5 } }
  sql: {},              // { "sql-01": { ok: true, fecha, repasar, ayuda, ayudaTipo } }
  speak: [],            // [{ id, fecha, wpm, palabras, seg }]
  dialogos: {},         // { id: { fecha, aciertos, total } }
  quiz: {},             // { id: { ok: n, mal: n } }
  quizRep: {},          // preguntas que fallaste y vuelven: { id: due (ms) }
  diario: { dia: null, nuevos: 0, quiz: 0 }, // contadores del botón «Seguir» (se reinician cada día)
  jefes: {},            // { 1: { fecha, puntaje } }
  bloques: {},          // { "2026-12-09": { "ida-mezcla": true } }
  proyecto: {},         // { "p01": { "0": true, "1": true } }
  audioSeg: 0,
  bienvenidaCerrada: false,
  cfg: {
    rate: 0.95,          // velocidad de la voz en inglés
    pausa: 1,            // multiplicador de pausas para pensar o repetir
    nuevosPorDia: 12,    // tarjetas nuevas por día (entre todos los mazos)
    voiceEn: "",
    voiceEs: "",
    esPrimero: true,     // conceptos: primero en español, después en inglés
    mediaSession: false, // controles con auriculares (experimental)
    sonidos: true,       // efectos de sonido en las lecciones
    metaXP: 30,          // meta diaria de XP
  },
});

function merge(def, obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj ?? def;
  const out = { ...def };
  for (const k of Object.keys(obj)) {
    out[k] = def && typeof def[k] === "object" && def[k] !== null && !Array.isArray(def[k]) ? merge(def[k], obj[k]) : obj[k];
  }
  return out;
}

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw) return merge(DEFAULTS(), raw);
  } catch (e) { /* estado corrupto: arrancamos de cero */ }
  return DEFAULTS();
}

export const S = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { console.warn("No se pudo guardar", e); }
}

// ---------- XP y racha ----------
export function addXP(n) {
  if (!n) return;
  const hoy = dayStr();
  S.xp += n;
  S.xpDia[hoy] = (S.xpDia[hoy] || 0) + n;
  if (S.racha.ultimo !== hoy) {
    const ayer = dayStr(addDays(new Date(), -1));
    S.racha.n = S.racha.ultimo === ayer ? S.racha.n + 1 : 1;
    S.racha.ultimo = hoy;
  }
  save();
  window.dispatchEvent(new CustomEvent("xp", { detail: n }));
}

export function rachaActual() {
  const hoy = dayStr(), ayer = dayStr(addDays(new Date(), -1));
  return S.racha.ultimo === hoy || S.racha.ultimo === ayer ? S.racha.n : 0;
}

export const xpHoy = () => S.xpDia[dayStr()] || 0;

// ---------- Repetición espaciada (SM-2 simplificado) ----------
// g: 0 = otra vez, 1 = bien, 2 = fácil
export function calificar(id, g) {
  const s = S.srs[id] || { reps: 0, ease: 2.5, ivl: 0, due: 0, lapses: 0 };
  if (g === 0) {
    s.reps = 0;
    s.ivl = 0;
    s.ease = Math.max(1.3, s.ease - 0.2);
    s.lapses = (s.lapses || 0) + 1;
    s.due = Date.now() + 10 * 60 * 1000; // vuelve en 10 minutos
  } else {
    if (s.reps === 0) s.ivl = g === 2 ? 3 : 1;
    else if (s.reps === 1) s.ivl = g === 2 ? 6 : 3;
    else s.ivl = Math.max(s.ivl + 1, Math.round(s.ivl * s.ease * (g === 2 ? 1.3 : 1)));
    if (g === 2) s.ease = Math.min(3.2, s.ease + 0.15);
    s.reps++;
    s.due = addDays(startOfDay(), s.ivl).getTime() + 4 * 3600 * 1000; // a las 4 a. m. del día que toca
  }
  S.srs[id] = s;
  save();
  return s;
}

export const vista = (id) => !!S.srs[id];
export const vence = (id) => !!S.srs[id] && S.srs[id].due <= Date.now();
export const aprendida = (id) => !!S.srs[id] && S.srs[id].ivl >= 3;

export function nuevosHoy(mazo) {
  const d = S.nuevosDia[dayStr()] || {};
  return mazo ? d[mazo] || 0 : Object.values(d).reduce((a, b) => a + b, 0);
}
export const cupoNuevos = () => Math.max(0, S.cfg.nuevosPorDia - nuevosHoy());

const manana = () => addDays(startOfDay(), 1).getTime() + 4 * 3600 * 1000; // mañana a las 4 a. m.

// Una tarjeta que necesitaste para entender algo: vuelve mañana para fijarla.
export function reforzar(id) {
  const s = S.srs[id];
  if (!s) S.srs[id] = { reps: 0, ease: 2.5, ivl: 0, due: manana(), lapses: 0 };
  else if (s.due > manana()) s.due = manana();
  save();
}

// Preguntas del quiz: la que fallás vuelve mañana; si la acertás cuando vuelve, sale de la lista.
export function respuestaQuiz(id, ok) {
  S.quiz[id] = S.quiz[id] || { ok: 0, mal: 0 };
  if (ok) {
    S.quiz[id].ok++;
    if (S.quizRep[id] && S.quizRep[id] <= Date.now()) delete S.quizRep[id];
  } else {
    S.quiz[id].mal++;
    S.quizRep[id] = manana();
  }
  save();
}

export function diario() {
  const hoy = dayStr();
  if (S.diario.dia !== hoy) S.diario = { dia: hoy, nuevos: 0, quiz: 0 };
  return S.diario;
}
export function contarNuevo(mazo) {
  const hoy = dayStr();
  // limpiar días viejos para no acumular basura
  for (const k of Object.keys(S.nuevosDia)) if (k !== hoy) delete S.nuevosDia[k];
  S.nuevosDia[hoy] = S.nuevosDia[hoy] || {};
  S.nuevosDia[hoy][mazo] = (S.nuevosDia[hoy][mazo] || 0) + 1;
  save();
}

// ---------- Bloques del plan diario ----------
export function bloqueHecho(id) {
  return !!(S.bloques[dayStr()] || {})[id];
}
export function toggleBloque(id) {
  const hoy = dayStr();
  S.bloques[hoy] = S.bloques[hoy] || {};
  S.bloques[hoy][id] = !S.bloques[hoy][id];
  // guardamos solo los últimos 30 días
  const dias = Object.keys(S.bloques).sort();
  while (dias.length > 30) delete S.bloques[dias.shift()];
  save();
  return S.bloques[hoy][id];
}

// ---------- Backup ----------
export function exportar() {
  return JSON.stringify(S);
}
export function importar(json) {
  const data = JSON.parse(json);
  if (!data || typeof data !== "object" || data.v !== 1) throw new Error("El archivo no parece un backup de esta app");
  const nuevo = merge(DEFAULTS(), data);
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, nuevo);
  save();
}
export function reiniciar() {
  const d = DEFAULTS();
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, d);
  save();
}
