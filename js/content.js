// Acceso al contenido + armado de sesiones (tarjetas, quiz, programas de audio).
import FRASES from "./data/frases.js";
import ERRORES from "./data/errores.js";
import CONCEPTOS, { TEMAS } from "./data/conceptos.js";
import QUIZ from "./data/quiz.js";
import DIALOGOS from "./data/dialogos.js";
import SPEAKING from "./data/speaking.js";
import { EJERCICIOS } from "./data/sql.js";
import { NIVELES } from "./data/plan.js";
import { AYUDA_SQL, AYUDA_QUIZ } from "./data/vinculos.js";
import { S, save, vence, vista, nuevosHoy, cupoNuevos, aprendida, diario } from "./store.js";
import { shuffle, dayStr } from "./util.js";

export { FRASES, ERRORES, CONCEPTOS, TEMAS, QUIZ, DIALOGOS, SPEAKING, EJERCICIOS, NIVELES };

export const MAZOS = {
  frases: { nombre: "Frases de trabajo", icono: "chat-circle-text", color: "azul", items: FRASES },
  errores: { nombre: "Errores típicos", icono: "warning-octagon", color: "rosa", items: ERRORES },
  conceptos: { nombre: "Conceptos backend", icono: "cpu", color: "morado", items: CONCEPTOS },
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
  const nuevasDisp = Math.min(sinVer, cupoNuevos());
  const aprendidas = items.filter((x) => aprendida(x.id)).length;
  return { total: items.length, vencidas, sinVer, nuevasDisp, aprendidas };
}

// Cola de una sesión: primero las vencidas, después las nuevas (en orden de nivel).
export function sesionTarjetas(mazo, filtroTema) {
  let items = MAZOS[mazo].items.filter(desbloqueado);
  if (filtroTema) items = items.filter((x) => x.tema === filtroTema);
  const vencidas = shuffle(items.filter((x) => vence(x.id))).sort((a, b) => S.srs[a.id].due - S.srs[b.id].due);
  const cupo = cupoNuevos();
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
  let pool = QUIZ.filter((q) => (nivel ? q.n === nivel : desbloqueado(q)) && quizEnsenado(q));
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
      { t: "wait", ms: 2500, mostrar: "¿Qué significa?" },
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
      { t: "wait", ms: 3500, mostrar: "Pensalo en inglés..." },
      { t: "say", text: e.bien.split(" / ")[0], lang: "en", rate: 0.9, mostrar: "→ " + e.bien },
      { t: "shadow" },
      { t: "say", text: e.por, lang: "es" },
      { t: "wait", ms: 900 },
    ],
  };
}

// La explicación línea a línea (en inglés, con código) se lee en pantalla, no en el audio en español.
function sinLineaALinea(a) {
  const out = [];
  let dentro = false;
  for (const l of a.replace(/```[\s\S]*?```/g, "").split("\n")) {
    if (l.startsWith("**Line by line:**")) { dentro = true; continue; }
    if (dentro && (l === "" || l.startsWith("`") || l.startsWith("→") || l.startsWith("**Result:**"))) continue;
    dentro = false;
    out.push(l);
  }
  return out.join("\n");
}

export function audioConcepto(c, esPrimero = S.cfg.esPrimero) {
  const pasos = [];
  if (esPrimero) {
    pasos.push({ t: "say", text: c.q, lang: "es", mostrar: "🇦🇷 " + c.q });
    pasos.push({ t: "say", text: sinLineaALinea(c.a), lang: "es" });
    pasos.push({ t: "wait", ms: 1500 });
  }
  pasos.push({ t: "say", text: c.qen, lang: "en", mostrar: c.qen });
  pasos.push({ t: "wait", ms: esPrimero ? 1500 : 4000, mostrar: "..." });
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
    pasos.push({ t: "say", text: p.q, lang: "en", mostrar: p.q });
    pasos.push({ t: "wait", ms: 4500, mostrar: "Respondé en voz baja..." });
    pasos.push({ t: "say", text: p.ops[0], lang: "en", mostrar: "→ " + p.ops[0] });
    pasos.push({ t: "wait", ms: 800 });
  });
  // Expresiones: siempre se explican antes de volver a escucharlo.
  pasos.push({ t: "say", text: "Expresiones del diálogo.", lang: "es" });
  d.vocab.forEach(([en, es]) => {
    pasos.push({ t: "say", text: en.replace(/\.\.\.|\(.*?\)/g, " "), lang: "en", rate: 0.9, mostrar: en });
    pasos.push({ t: "wait", ms: 700 });
    pasos.push({ t: "say", text: es, lang: "es", mostrar: en + " = " + es });
    pasos.push({ t: "wait", ms: 700 });
  });
  pasos.push({ t: "say", text: "Ahora, de nuevo, más despacio. Fijate si reconocés las expresiones.", lang: "es" });
  pasos.push(...lineas(0.85));
  return { titulo: d.titulo, pasos };
}

export const PROGRAMAS = {
  mezcla: { nombre: "Mezcla del día", icono: "squares-four", color: "morado", min: "≈ 30 min", desc: "Frases + errores + un diálogo + conceptos, intercalados." },
  frases: { nombre: "Frases de trabajo", icono: "chat-circle-text", color: "azul", min: "≈ 20 min", desc: "Escuchá, adiviná, repetí murmurando (shadowing)." },
  errores: { nombre: "Errores típicos", icono: "warning-octagon", color: "rosa", min: "≈ 10 min", desc: "¿Cómo se dice...? Pensalo y escuchá la versión nativa." },
  conceptos: { nombre: "Conceptos backend", icono: "cpu", color: "verde", min: "≈ 30 min", desc: "Primero en español, después en inglés (configurable)." },
  dialogos: { nombre: "Diálogos de trabajo", icono: "chats", color: "oro", min: "≈ 20 min", desc: "Standups, Slack, code reviews, entrevistas. Con preguntas." },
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

// ---------- Ayuda en el momento ----------
const TODAS = new Map();
for (const [mazo, m] of Object.entries(MAZOS)) for (const x of m.items) TODAS.set(x.id, { mazo, x });
export const tarjeta = (id) => TODAS.get(id) || null;

export const ayudaSql = (id) => (AYUDA_SQL[id] || []).filter((k) => TODAS.has(k));
export function ayudaQuiz(q) {
  const k = AYUDA_QUIZ[q.id] || "f-" + q.id.slice(2);
  return TODAS.has(k) ? [k] : [];
}

// Preguntas que ya fallaste antes de que existiera el repaso automático: vuelven una vez.
if (!S.migrRepaso) {
  for (const [id, r] of Object.entries(S.quiz)) if (r.mal > 0 && r.mal >= r.ok) S.quizRep[id] = Date.now();
  S.migrRepaso = true;
  save();
}

// ---------- «Seguir»: qué toca ahora ----------
// Orden: 1) tarjetas para repasar, 2) preguntas que fallaste, 3) ejercicios SQL para repetir,
// 4) algo nuevo, rotando entre tarjetas, quiz, SQL, diálogos y speaking.
const ROTACION = ["tarjeta", "tarjeta", "tarjeta", "quiz", "tarjeta", "tarjeta", "sql", "tarjeta", "quiz", "dialogo", "tarjeta", "speaking"];
const QUIZ_NUEVAS_DIA = 5, SQL_NUEVOS_DIA = 2;

export function siguientePaso({ viaje = false, saltar = new Set() } = {}) {
  const hoy = dayStr(), ahora = Date.now(), d = diario();
  const libre = (tipo) => !saltar.has(tipo); // «Ahora no» saltea ese tipo de actividad por esta vez

  const vencidas = [...TODAS.values()].filter(({ x }) => desbloqueado(x) && vence(x.id)).sort((a, b) => S.srs[a.x.id].due - S.srs[b.x.id].due);
  if (vencidas.length) return { tipo: "tarjeta", mazo: vencidas[0].mazo, item: vencidas[0].x, repaso: true };

  const q = QUIZ.find((x) => desbloqueado(x) && S.quizRep[x.id] && S.quizRep[x.id] <= ahora);
  if (q) return { tipo: "quiz", item: q, repaso: true };

  if (!viaje) {
    const e = EJERCICIOS.find((x) => desbloqueado(x) && sqlEstado(x.id) === "repasar" && S.sql[x.id].fecha !== hoy);
    if (e && libre("sql")) return { tipo: "sql", item: e, repaso: true };
  }

  const nuevo = {
    tarjeta: () => {
      if (!cupoNuevos()) return null;
      const mazos = Object.keys(MAZOS).filter((m) => MAZOS[m].items.some((x) => desbloqueado(x) && !vista(x.id)));
      if (!mazos.length) return null;
      const mazo = mazos.sort((a, b) => nuevosHoy(a) - nuevosHoy(b))[0];
      return { tipo: "tarjeta", mazo, item: MAZOS[mazo].items.find((x) => desbloqueado(x) && !vista(x.id)) };
    },
    quiz: () => {
      if (d.quiz >= QUIZ_NUEVAS_DIA) return null;
      const x = QUIZ.find((y) => desbloqueado(y) && !S.quiz[y.id]);
      return x ? { tipo: "quiz", item: x } : null;
    },
    sql: () => {
      if (viaje || !libre("sql") || Object.values(S.sql).filter((r) => r.ok && r.fecha === hoy).length >= SQL_NUEVOS_DIA) return null;
      const x = EJERCICIOS.find((y) => desbloqueado(y) && !S.sql[y.id]?.ok);
      return x ? { tipo: "sql", item: x } : null;
    },
    dialogo: () => {
      if (!libre("dialogo") || Object.values(S.dialogos).some((r) => r.fecha === hoy)) return null;
      const x = DIALOGOS.find((y) => desbloqueado(y) && !S.dialogos[y.id]);
      return x ? { tipo: "dialogo", item: x } : null;
    },
    speaking: () => {
      if (viaje || !libre("speaking") || S.speak.some((r) => r.fecha === hoy)) return null;
      const veces = (id) => S.speak.filter((r) => r.id === id).length;
      const x = SPEAKING.filter((y) => desbloqueado(y)).sort((a, b) => veces(a.id) - veces(b.id))[0];
      return x ? { tipo: "speaking", item: x } : null;
    },
  };
  for (let k = 0; k < ROTACION.length; k++) {
    const p = nuevo[ROTACION[(d.nuevos + k) % ROTACION.length]]();
    if (p) return p;
  }
  return { tipo: "fin" };
}

// Resumen para la pantalla «Hoy».
export function resumenHoy() {
  const hoy = dayStr(), ahora = Date.now();
  return {
    tarjetas: [...TODAS.values()].filter(({ x }) => desbloqueado(x) && vence(x.id)).length,
    quiz: QUIZ.filter((x) => desbloqueado(x) && S.quizRep[x.id] && S.quizRep[x.id] <= ahora).length,
    sql: EJERCICIOS.filter((x) => desbloqueado(x) && sqlEstado(x.id) === "repasar" && S.sql[x.id].fecha !== hoy).length,
    nuevas: cupoNuevos(),
  };
}

// ---------- Puntos flojos ----------
export function puntosFlojos() {
  const out = [];
  const porConcepto = new Map();
  for (const e of EJERCICIOS) {
    if (sqlEstado(e.id) !== "repasar") continue;
    const k = ayudaSql(e.id)[0] || e.id;
    if (!porConcepto.has(k)) porConcepto.set(k, []);
    porConcepto.get(k).push(e);
  }
  for (const [k, ejs] of porConcepto) {
    const t = tarjeta(k);
    out.push({ icono: "database", titulo: t ? t.x.q : ejs[0].titulo, detalle: `${ejs.length} ejercicio${ejs.length > 1 ? "s" : ""} SQL con ayuda: ${ejs.map((e) => e.titulo).join(", ")}`, ver: t ? [k] : [], peso: 10 + ejs.length });
  }
  for (const q of QUIZ) {
    const r = S.quiz[q.id];
    if (!r || !r.mal || (r.ok > r.mal && !S.quizRep[q.id])) continue;
    out.push({ icono: "question", titulo: q.q.replace(/\*\*|`/g, ""), detalle: `Quiz: fallada ${r.mal} vez${r.mal > 1 ? "es" : ""}`, ver: ayudaQuiz(q), exp: q.exp, correcta: q.ops[0], peso: 5 + r.mal });
  }
  for (const [id, s] of Object.entries(S.srs)) {
    const t = tarjeta(id);
    if (!t || !s.lapses || aprendida(id)) continue;
    out.push({ icono: MAZOS[t.mazo].icono, titulo: t.x.en || t.x.q || t.x.es, detalle: `Tarjeta: te la olvidaste ${s.lapses} vez${s.lapses > 1 ? "es" : ""}`, ver: [id], peso: 3 + s.lapses });
  }
  return out.sort((a, b) => b.peso - a.peso);
}

// ---------- Camino de lecciones ----------
// Cada nivel es un camino de nodos: lecciones (frases, conceptos, errores), ejercicios SQL
// (justo después de la lección que enseña lo que necesitan), diálogos, speaking y el jefe al final.
const TAM = { frases: 5, errores: 4, conceptos: 3 };
const cacheCamino = {};
const resumir = (s, n = 60) => (s.length > n ? s.slice(0, n - 1).trim() + "…" : s);

export function camino(n) {
  if (cacheCamino[n]) return cacheCamino[n];
  const trozos = (mazo) => {
    const it = MAZOS[mazo].items.filter((x) => x.n === n);
    const out = [];
    for (let i = 0; i < it.length; i += TAM[mazo]) out.push(it.slice(i, i + TAM[mazo]));
    return out;
  };
  const T = { frases: trozos("frases"), conceptos: trozos("conceptos"), errores: trozos("errores") };
  const sqlPend = EJERCICIOS.filter((e) => e.n === n);
  const dlg = DIALOGOS.filter((d) => d.n === n), spk = SPEAKING.filter((s) => s.n === n);
  const nodos = [], aprendidos = new Set(), listos = [];
  const num = { frases: 0, conceptos: 0, errores: 0 };
  let lecciones = 0;
  const sabe = (k) => aprendidos.has(k) || !TODAS.has(k) || TODAS.get(k).x.n < n;
  const max = Math.max(...Object.values(T).map((t) => t.length));
  for (let i = 0; i < max; i++) {
    for (const mazo of ["frases", "conceptos", "errores"]) {
      const t = T[mazo][i];
      if (!t) continue;
      num[mazo]++;
      lecciones++;
      const titulo = mazo === "frases" ? `Frases de trabajo ${num.frases}` : mazo === "errores" ? `Errores típicos ${num.errores}` : TEMAS[t[0].tema] || "Conceptos";
      const sub = mazo === "frases" ? t.map((x) => x.en).join(" · ") : mazo === "errores" ? t.map((x) => x.es).join(" · ") : t.map((x) => x.q).join(" · ");
      nodos.push({ id: `n${n}-${mazo}-${num[mazo]}`, tipo: "leccion", mazo, items: t.map((x) => x.id), titulo, sub: resumir(sub, 90) });
      if (mazo === "conceptos") {
        t.forEach((x) => aprendidos.add(x.id));
        for (const e of [...sqlPend]) if ((AYUDA_SQL[e.id] || []).every(sabe)) { listos.push(e); sqlPend.splice(sqlPend.indexOf(e), 1); }
      }
      for (let k = 0; k < 2 && listos.length; k++) { const e = listos.shift(); nodos.push({ id: `n${n}-${e.id}`, tipo: "sql", ref: e.id, titulo: e.titulo, sub: resumir(e.enunciado.split("\n")[0], 90) }); }
      if (lecciones % 4 === 0 && dlg.length) { const d = dlg.shift(); nodos.push({ id: `n${n}-${d.id}`, tipo: "dialogo", ref: d.id, titulo: d.titulo, sub: d.contexto }); }
      if (lecciones % 6 === 0 && spk.length) { const s = spk.shift(); nodos.push({ id: `n${n}-${s.id}`, tipo: "speaking", ref: s.id, titulo: s.titulo, sub: resumir(s.prompt, 90) }); }
    }
  }
  for (const e of [...listos, ...sqlPend]) nodos.push({ id: `n${n}-${e.id}`, tipo: "sql", ref: e.id, titulo: e.titulo, sub: resumir(e.enunciado.split("\n")[0], 90) });
  for (const d of dlg) nodos.push({ id: `n${n}-${d.id}`, tipo: "dialogo", ref: d.id, titulo: d.titulo, sub: d.contexto });
  for (const s of spk) nodos.push({ id: `n${n}-${s.id}`, tipo: "speaking", ref: s.id, titulo: s.titulo, sub: resumir(s.prompt, 90) });
  nodos.push({ id: `n${n}-jefe`, tipo: "jefe", n, titulo: `Jefe del nivel ${n}`, sub: "Ganale para pasar al nivel siguiente" });
  return (cacheCamino[n] = nodos);
}

// Estado de un nodo: { hecho, progreso (0..1), repasar }
export function estadoNodo(nodo) {
  switch (nodo.tipo) {
    case "leccion": {
      const v = nodo.items.filter((id) => vista(id)).length;
      return { hecho: v === nodo.items.length, progreso: v / nodo.items.length };
    }
    case "sql": { const e = sqlEstado(nodo.ref); return { hecho: !!e, progreso: e ? 1 : 0, repasar: e === "repasar" }; }
    case "dialogo": return { hecho: !!S.dialogos[nodo.ref], progreso: S.dialogos[nodo.ref] ? 1 : 0 };
    case "speaking": { const h = S.speak.some((r) => r.id === nodo.ref); return { hecho: h, progreso: h ? 1 : 0 }; }
    case "jefe": return { hecho: !!S.jefes[nodo.n] || S.nivel > nodo.n, progreso: 0 };
  }
  return { hecho: false, progreso: 0 };
}

export function nodoActual(n = S.nivel) {
  return camino(n).find((x) => !estadoNodo(x).hecho) || null;
}
export const buscarNodo = (id) => { for (let n = 1; n <= 6; n++) { const x = camino(n).find((y) => y.id === id); if (x) return x; } return null; };

// La tarjeta que enseña lo que pregunta una pregunta del quiz.
export const tarjetaDeQuiz = (q) => { const k = ayudaQuiz(q)[0]; return k ? TODAS.get(k) : null; };
// Regla: nunca se pregunta algo que la app todavía no te enseñó.
export const quizEnsenado = (q) => { const t = tarjetaDeQuiz(q); return !!t && vista(t.x.id); };

// Preguntas del quiz que practican una tarjeta (al revés de AYUDA_QUIZ).
export const quizDe = (id) => QUIZ.filter((q) => ayudaQuiz(q)[0] === id);

// Tarjetas vencidas de todos los mazos, la más atrasada primero.
export const vencidasTodas = () => [...TODAS.values()].filter(({ x }) => desbloqueado(x) && vence(x.id)).sort((a, b) => S.srs[a.x.id].due - S.srs[b.x.id].due);
export const quizParaRepasar = () => QUIZ.filter((x) => desbloqueado(x) && S.quizRep[x.id] && S.quizRep[x.id] <= Date.now());
