// Acceso al contenido + armado de sesiones (tarjetas, quiz, programas de audio).
import FRASES from "./data/frases.js";
import ERRORES from "./data/errores.js";
import CONCEPTOS, { TEMAS } from "./data/conceptos.js";
import QUIZ from "./data/quiz.js";
import DIALOGOS from "./data/dialogos.js";
import SPEAKING from "./data/speaking.js";
import { EJERCICIOS } from "./data/sql.js";
import { NIVELES } from "./data/plan.js";
import { S, vence, vista, nuevosHoy, aprendida } from "./store.js";
import { shuffle } from "./util.js";

export { FRASES, ERRORES, CONCEPTOS, TEMAS, QUIZ, DIALOGOS, SPEAKING, EJERCICIOS, NIVELES };

export const MAZOS = {
  frases: { nombre: "Frases de trabajo", icono: "💬", items: FRASES },
  errores: { nombre: "Errores típicos", icono: "🚫", items: ERRORES },
  conceptos: { nombre: "Conceptos backend", icono: "⚙️", items: CONCEPTOS },
};

export const desbloqueado = (x) => x.n <= S.nivel;

// Estado de un ejercicio SQL: "limpio" (resuelto sin ayuda), "repasar" (resuelto con pista o solución:
// hay que repetirlo otro día sin ayuda para que cuente para el jefe) o null (sin resolver).
export function sqlEstado(id) {
  const st = S.sql[id];
  if (!st?.ok) return null;
  return (st.repasar ?? !!st.vioSolucion) ? "repasar" : "limpio";
}

export function estadoMazo(mazo) {
  const items = MAZOS[mazo].items.filter(desbloqueado);
  const vencidas = items.filter((x) => vence(x.id)).length;
  const sinVer = items.filter((x) => !vista(x.id)).length;
  const nuevasDisp = Math.min(sinVer, Math.max(0, S.cfg.nuevosPorDia - nuevosHoy(mazo)));
  const aprendidas = items.filter((x) => aprendida(x.id)).length;
  return { total: items.length, vencidas, sinVer, nuevasDisp, aprendidas };
}

// Cola de una sesión: primero las vencidas, después las nuevas (en orden de nivel).
export function sesionTarjetas(mazo, filtroTema) {
  let items = MAZOS[mazo].items.filter(desbloqueado);
  if (filtroTema) items = items.filter((x) => x.tema === filtroTema);
  const vencidas = shuffle(items.filter((x) => vence(x.id))).sort((a, b) => S.srs[a.id].due - S.srs[b.id].due);
  const cupo = Math.max(0, S.cfg.nuevosPorDia - nuevosHoy(mazo));
  const nuevas = items.filter((x) => !vista(x.id)).slice(0, cupo);
  return [...vencidas.slice(0, 80), ...nuevas];
}

// Modo «adelantar»: las que vencen más pronto, aunque no les toque hoy.
export function sesionExtra(mazo) {
  return MAZOS[mazo].items
    .filter((x) => desbloqueado(x) && vista(x.id))
    .sort((a, b) => S.srs[a.id].due - S.srs[b.id].due)
    .slice(0, 20);
}

export function sesionQuiz(tema, nivel) {
  let pool = QUIZ.filter((q) => (nivel ? q.n === nivel : desbloqueado(q)));
  if (tema) pool = pool.filter((q) => q.tema === tema);
  // prioridad: las que fallaste o nunca viste
  const peso = (q) => { const s = S.quiz[q.id]; if (!s) return 2; return (s.mal || 0) * 2 - (s.ok || 0) + 1; };
  return shuffle(pool).sort((a, b) => peso(b) - peso(a)).slice(0, 10);
}

// ---------- Programas de audio ----------
// Pasos: { t: "say", text, lang, rate, hablante, mostrar } | { t: "wait", ms, mostrar } | { t: "shadow" }

function itemsAudioDe(mazo, cant) {
  const items = MAZOS[mazo].items.filter(desbloqueado);
  const vencidas = items.filter((x) => vence(x.id));
  const recientes = items.filter((x) => vista(x.id) && !vence(x.id)).sort((a, b) => (S.srs[b.id].due) - (S.srs[a.id].due));
  const nuevas = items.filter((x) => !vista(x.id));
  // vencidas + algunas nuevas (preescucha) + repaso de lo ya visto; si falta, se completa con nuevas
  const k = Math.ceil(cant / 3);
  const lista = [...shuffle(vencidas), ...nuevas.slice(0, k), ...shuffle(recientes), ...nuevas.slice(k)];
  const vistos = new Set();
  return lista.filter((x) => (vistos.has(x.id) ? false : vistos.add(x.id))).slice(0, cant);
}

export function audioFrase(f) {
  return {
    titulo: f.en,
    pasos: [
      { t: "say", text: f.en, lang: "en" },
      { t: "wait", ms: 2500, mostrar: "🤔 ¿Qué significa?" },
      { t: "say", text: f.es, lang: "es", mostrar: "🇦🇷 " + f.es },
      { t: "say", text: f.ex, lang: "en", rate: 0.9 },
      { t: "say", text: f.exEs, lang: "es", mostrar: "🇦🇷 " + f.exEs },
      { t: "say", text: f.ex, lang: "en", rate: 0.9 },
      { t: "shadow" },
      { t: "say", text: f.ex, lang: "en" },
      { t: "wait", ms: 900 },
    ],
  };
}

export function audioError(e) {
  return {
    titulo: e.bien,
    pasos: [
      { t: "say", text: "¿Cómo se dice: " + e.es + "?", lang: "es", mostrar: "🇦🇷 " + e.es },
      { t: "wait", ms: 3500, mostrar: "🤔 Pensalo en inglés..." },
      { t: "say", text: e.bien.split(" / ")[0], lang: "en", rate: 0.9, mostrar: "✅ " + e.bien },
      { t: "shadow" },
      { t: "say", text: e.por, lang: "es" },
      { t: "wait", ms: 900 },
    ],
  };
}

export function audioConcepto(c, esPrimero = S.cfg.esPrimero) {
  const pasos = [];
  if (esPrimero) {
    pasos.push({ t: "say", text: c.q, lang: "es", mostrar: "🇦🇷 " + c.q });
    pasos.push({ t: "say", text: c.a, lang: "es" });
    pasos.push({ t: "wait", ms: 1500 });
  }
  pasos.push({ t: "say", text: c.qen, lang: "en", mostrar: "❓ " + c.qen });
  pasos.push({ t: "wait", ms: esPrimero ? 1500 : 4000, mostrar: "🤔 ..." });
  pasos.push({ t: "say", text: c.en, lang: "en", rate: 0.92 });
  pasos.push({ t: "wait", ms: 1500 });
  return { titulo: c.qen, pasos };
}

export function audioDialogo(d) {
  const hablantes = [...new Set(d.lineas.map((l) => l[0]))];
  const lineas = (rate) => d.lineas.map(([quien, txt]) => ({ t: "say", text: txt, lang: "en", rate, hablante: hablantes.indexOf(quien), mostrar: quien + ": " + txt }));
  const pasos = [
    { t: "say", text: "Diálogo: " + d.titulo + ". " + d.contexto, lang: "es" },
    { t: "wait", ms: 800 },
    ...lineas(1),
    { t: "wait", ms: 1200 },
    { t: "say", text: "Preguntas.", lang: "es" },
  ];
  d.preguntas.forEach((p) => {
    pasos.push({ t: "say", text: p.q, lang: "en", mostrar: "❓ " + p.q });
    pasos.push({ t: "wait", ms: 4500, mostrar: "🤔 Respondé en voz baja..." });
    pasos.push({ t: "say", text: p.ops[0], lang: "en", mostrar: "✅ " + p.ops[0] });
    pasos.push({ t: "wait", ms: 800 });
  });
  // Expresiones: siempre se explican antes de volver a escucharlo.
  pasos.push({ t: "say", text: "Expresiones del diálogo.", lang: "es" });
  d.vocab.forEach(([en, es]) => {
    pasos.push({ t: "say", text: en.replace(/\.\.\.|\(.*?\)/g, " "), lang: "en", rate: 0.9, mostrar: "💬 " + en });
    pasos.push({ t: "wait", ms: 700 });
    pasos.push({ t: "say", text: es, lang: "es", mostrar: "💬 " + en + " = " + es });
    pasos.push({ t: "wait", ms: 700 });
  });
  pasos.push({ t: "say", text: "Ahora, de nuevo, más despacio. Fijate si reconocés las expresiones.", lang: "es" });
  pasos.push(...lineas(0.85));
  return { titulo: d.titulo, pasos };
}

export const PROGRAMAS = {
  mezcla: { nombre: "Mezcla del día", icono: "🎲", min: "≈ 30 min", desc: "Frases + errores + un diálogo + conceptos, intercalados." },
  frases: { nombre: "Frases de trabajo", icono: "💬", min: "≈ 20 min", desc: "Escuchá, adiviná, repetí murmurando (shadowing)." },
  errores: { nombre: "Errores típicos", icono: "🚫", min: "≈ 10 min", desc: "¿Cómo se dice...? Pensalo y escuchá la versión nativa." },
  conceptos: { nombre: "Conceptos backend", icono: "⚙️", min: "≈ 30 min", desc: "Primero en español, después en inglés (configurable)." },
  dialogos: { nombre: "Diálogos de trabajo", icono: "🎭", min: "≈ 20 min", desc: "Standups, Slack, code reviews, entrevistas. Con preguntas." },
};

export function armarPrograma(id) {
  if (id === "frases") return itemsAudioDe("frases", 25).map(audioFrase);
  if (id === "errores") return itemsAudioDe("errores", 15).map(audioError);
  if (id === "conceptos") return itemsAudioDe("conceptos", 12).map((c) => audioConcepto(c));
  if (id === "dialogos") return shuffle(DIALOGOS.filter(desbloqueado)).slice(0, 4).map(audioDialogo);
  if (id === "mezcla") {
    const fr = itemsAudioDe("frases", 12).map(audioFrase);
    const er = itemsAudioDe("errores", 5).map(audioError);
    const co = itemsAudioDe("conceptos", 5).map((c) => audioConcepto(c));
    const di = shuffle(DIALOGOS.filter(desbloqueado)).slice(0, 1).map(audioDialogo);
    const out = [];
    // intercalar: 3 frases, 1 error, 1 concepto...
    while (fr.length || er.length || co.length) {
      out.push(...fr.splice(0, 3));
      if (er.length) out.push(er.shift());
      if (co.length) out.push(co.shift());
      if (out.length > 8 && di.length) out.push(di.shift());
    }
    out.push(...di);
    return out;
  }
  return [];
}

// ---------- Requisitos del jefe de cada nivel ----------
export function requisitosJefe(n) {
  const tarjetas = [...FRASES, ...ERRORES, ...CONCEPTOS].filter((x) => x.n === n);
  const vistas = tarjetas.filter((x) => vista(x.id)).length;
  const sqlN = EJERCICIOS.filter((e) => e.n === n);
  const sqlOk = sqlN.filter((e) => sqlEstado(e.id) === "limpio").length;
  const sqlRep = sqlN.filter((e) => sqlEstado(e.id) === "repasar").length;
  const spN = SPEAKING.filter((s) => s.n === n);
  const spOk = new Set(S.speak.filter((r) => spN.some((s) => s.id === r.id)).map((r) => r.id)).size;
  const dlgN = DIALOGOS.filter((d) => d.n === n);
  const dlgOk = dlgN.filter((d) => S.dialogos[d.id]).length;
  const req = [
    { txt: "Ver el 80 % de las tarjetas del nivel", hecho: vistas, meta: Math.ceil(tarjetas.length * 0.8) },
    { txt: "Resolver sin ayuda el 70 % de los ejercicios SQL" + (sqlRep ? ` (${sqlRep} para repetir sin pista ni solución)` : ""), hecho: sqlOk, meta: Math.ceil(sqlN.length * 0.7) },
    { txt: "Practicar speaking", hecho: spOk, meta: Math.min(2, spN.length) },
    { txt: "Completar los diálogos", hecho: dlgOk, meta: dlgN.length },
  ].filter((r) => r.meta > 0);
  return { req, listo: req.every((r) => r.hecho >= r.meta), preguntas: QUIZ.filter((q) => q.n === n).length };
}
