// Lecciones interactivas: ejercicios armados a partir de las tarjetas y el quiz,
// con feedback inmediato, combos, sonidos y pantalla final.
import { esc, fmt, shuffle, dayStr } from "./util.js";
import { S, save, addXP, calificar, vista, contarNuevo, respuestaQuiz, reforzar, rachaActual, xpHoy, cupoNuevos } from "./store.js";
import * as tts from "./tts.js";
import * as C from "./content.js";
import { sonido, vibrar, confeti, contarHasta } from "./sfx.js";
import { ic } from "./icons.js";
import { pato } from "./pato.js";

// ---------- utilidades ----------
const primera = (s) => s.split(" / ")[0].replace(/\s*\([^)]*\)/g, "").trim();
const sinPuntos = (s) => s.replace(/\.\.\.|…/g, "").trim();
const tokens = (s) => sinPuntos(s).split(/\s+/).filter(Boolean);
const norm = (s) => s.toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9'?]+/g, " ").trim();
const elegir = (arr, n, excluir = []) => shuffle(arr.filter((x, i) => arr.indexOf(x) === i && !excluir.includes(x))).slice(0, n);

export function botonVoz(texto, lang = "en", etiqueta = "") {
  return `<button class="btn-voz" data-act="voz" data-lang="${lang}" data-txt="${esc(texto)}" aria-label="Escuchar">${ic("speaker-high")}${etiqueta ? ` ${etiqueta}` : ""}</button>`;
}

// Explicación de una tarjeta (concepto, frase o error típico), para mostrar en el momento.
export function explicacionHTML(id) {
  const t = C.tarjeta(id);
  if (!t) return "";
  const x = t.x;
  if (t.mazo === "frases") return `<div class="explica"><div class="explica-en">${esc(x.en)} ${botonVoz(x.en)}</div><p>${esc(x.es)}</p><p class="sutil">${esc(x.ex)}<br>${esc(x.exEs)}</p></div>`;
  if (t.mazo === "errores") return `<div class="explica"><p class="correcto">${ic("check-circle")} ${esc(x.bien)} ${botonVoz(primera(x.bien))}</p><p class="incorrecto">${ic("x-circle")} ${esc(x.mal)}</p><p>${esc(x.por)}</p></div>`;
  return `<div class="explica"><b>${esc(x.q)}</b><div class="respuesta">${fmt(x.a)}</div></div>`;
}

// ---------- armado de ejercicios ----------
// Cada ejercicio: { tipo, id (tarjeta) | quiz, ... }. tipo: intro · mc · armar · pares
const pool = (mazo) => C.MAZOS[mazo].items;

function ejFrase(x, variante) {
  const otras = pool("frases").filter((y) => y.id !== x.id);
  const base = { id: x.id, mazo: "frases", explica: [x.id] };
  if (variante === "significado") return { ...base, tipo: "mc", titulo: "¿Qué significa?", prompt: `<div class="ej-grande">${esc(x.en)} ${botonVoz(x.en)}</div>`, voz: x.en, opciones: shuffle([x.es, ...elegir(otras.map((y) => y.es), 3, [x.es])]), correcta: x.es };
  if (variante === "inverso") return { ...base, tipo: "mc", titulo: "¿Cómo lo dirías en inglés?", prompt: `<div class="ej-grande es">${esc(x.es)}</div>`, opciones: shuffle([x.en, ...elegir(otras.map((y) => y.en), 3, [x.en])]), correcta: x.en, vozDespues: x.en };
  if (variante === "escuchar") return { ...base, tipo: "mc", titulo: "¿Qué escuchaste?", prompt: `<button class="btn-escuchar" data-act="voz" data-lang="en" data-txt="${esc(x.en)}">${ic("speaker-high")}</button><button class="btn-escuchar lento" data-act="voz" data-lang="en" data-rate="0.7" data-txt="${esc(x.en)}">${ic("timer")}</button>`, voz: x.en, opciones: shuffle([x.en, ...elegir(otras.map((y) => y.en), 3, [x.en])]), correcta: x.en };
  if (variante === "completar") {
    const frase = sinPuntos(x.en);
    const i = x.ex.toLowerCase().indexOf(frase.toLowerCase());
    if (i < 0) return ejFrase(x, "inverso");
    const hueco = x.ex.slice(0, i) + "_____" + x.ex.slice(i + frase.length);
    return { ...base, tipo: "mc", titulo: "Completá la frase", prompt: `<div class="ej-grande">${esc(hueco)}</div><p class="sutil">${esc(x.exEs)}</p>`, opciones: shuffle([frase, ...elegir(otras.map((y) => sinPuntos(y.en)), 3, [frase])]), correcta: frase, vozDespues: x.ex };
  }
  // armar
  const t = tokens(x.en);
  if (t.length < 2 || t.length > 9) return ejFrase(x, "inverso");
  const extra = elegir(otras.flatMap((y) => tokens(y.en)), 3, t);
  return { ...base, tipo: "armar", titulo: "Armá la frase en inglés", prompt: `<div class="ej-grande es">${esc(x.es)}</div>`, objetivo: t, banco: shuffle([...t, ...extra]), vozDespues: sinPuntos(x.en) };
}

function ejError(x, variante) {
  const bien = primera(x.bien);
  const base = { id: x.id, mazo: "errores", explica: [x.id] };
  if (variante === "correcta") return { ...base, tipo: "mc", titulo: "¿Cuál está bien dicha?", prompt: `<p class="sutil">Querés decir:</p><div class="ej-grande es">${esc(x.es)}</div>`, opciones: shuffle([bien, x.mal]), correcta: bien, vozDespues: bien };
  const t = tokens(bien);
  if (t.length < 2 || t.length > 10) return ejError(x, "correcta");
  const deMal = tokens(x.mal).filter((w) => !t.map(norm).includes(norm(w)));
  const extra = [...new Set(deMal)].slice(0, 3);
  if (extra.length < 2) extra.push(...elegir(pool("errores").flatMap((y) => tokens(primera(y.bien))), 2, t));
  return { ...base, tipo: "armar", titulo: "Decilo bien en inglés", prompt: `<div class="ej-grande es">${esc(x.es)}</div>`, objetivo: t, banco: shuffle([...t, ...extra]), vozDespues: bien };
}

function ejConcepto(x) {
  const mismos = pool("conceptos").filter((y) => y.id !== x.id && y.tema === x.tema);
  const otros = pool("conceptos").filter((y) => y.id !== x.id);
  const ops = elegir(mismos.map((y) => y.q), 3);
  if (ops.length < 3) ops.push(...elegir(otros.map((y) => y.q), 3 - ops.length, ops));
  return { id: x.id, mazo: "conceptos", explica: [x.id], tipo: "mc", titulo: "¿De qué concepto habla?",
    prompt: `<p class="ej-en">${esc(x.en)}</p>${botonVoz(x.en, "en", "Escuchar")}`, opciones: shuffle([x.q, ...ops]), correcta: x.q };
}

function ejQuiz(q) {
  return { quiz: q.id, tipo: "mc", titulo: q.tema === "en" ? "Inglés" : C.TEMAS[q.tema] || "Pregunta", prompt: `<div class="ej-pregunta">${fmt(q.q)}</div>`,
    opciones: shuffle([...q.ops]), correcta: q.ops[0], exp: q.exp, explica: C.ayudaQuiz(q) };
}

function intro(t) {
  return { tipo: "intro", id: t.x.id, mazo: t.mazo };
}

// Un ejercicio para una tarjeta; «nro» elige la variante (0 = el más fácil).
function ejercicioPara(t, nro = 0) {
  const x = t.x;
  if (t.mazo === "frases") return ejFrase(x, [["significado", "escuchar"], ["armar", "inverso", "completar"], ["escuchar", "completar", "inverso", "armar", "significado"]][Math.min(nro, 2)][Math.floor(Math.random() * [2, 3, 5][Math.min(nro, 2)])]);
  if (t.mazo === "errores") return ejError(x, nro === 0 ? "correcta" : "armar");
  if (nro > 0) { const qs = C.quizDe(x.id); if (qs.length) return ejQuiz(qs[0]); }
  return ejConcepto(x);
}

function pares(items) {
  const fr = items.filter((t) => t.mazo === "frases").slice(0, 5);
  if (fr.length < 3) return null;
  return { tipo: "pares", titulo: "Uní cada frase con su significado", pares: fr.map((t) => [t.x.en, t.x.es]) };
}

function repasos(max, excluir = new Set()) {
  return C.vencidasTodas().filter((t) => !excluir.has(t.x.id)).slice(0, max).map((t) => ejercicioPara(t, 2));
}

// Lección de un nodo del camino: lo nuevo con su presentación + repasos que tocan.
export function leccionNodo(nodo) {
  const items = nodo.items.map(C.tarjeta).filter(Boolean);
  const nuevos = items.filter((t) => !vista(t.x.id));
  const conocidos = items.filter((t) => vista(t.x.id));
  const ej = [];
  nuevos.forEach((t, i) => {
    ej.push(intro(t));
    if (i > 0) ej.push(ejercicioPara(nuevos[i - 1], 0));
  });
  if (nuevos.length) ej.push(ejercicioPara(nuevos[nuevos.length - 1], 0));
  const mezcla = [
    ...nuevos.map((t) => ejercicioPara(t, 1)),
    ...conocidos.map((t) => ejercicioPara(t, 2)),
    ...repasos(4, new Set(nodo.items)),
    ...C.quizParaRepasar().filter(C.quizEnsenado).slice(0, 2).map(ejQuiz),
  ];
  ej.push(...shuffle(mezcla));
  const p = pares(items);
  if (p) ej.push(p);
  return ej;
}

// Repaso: lo vencido, lo que fallaste y tus puntos flojos.
export function leccionRepaso() {
  // Grupos que no se separan al mezclar: lo que todavía no viste va primero explicado y después preguntado.
  const grupos = repasos(8).map((e) => [e]);
  const ya = new Set(grupos.map(([e]) => e.id));
  let nuevosAca = 0; // como mucho 3 temas nuevos por repaso, para que no se vuelva una clase
  const ensenar = (t) => { if (vista(t.x.id)) return []; nuevosAca++; return [intro(t), ejercicioPara(t, 0)]; };
  for (const q of C.quizParaRepasar().slice(0, 3)) {
    const t = C.tarjetaDeQuiz(q);
    if (!t || (!vista(t.x.id) && !ya.has(t.x.id) && nuevosAca >= 3)) continue;
    grupos.push([...(ya.has(t.x.id) ? [] : ensenar(t)), ejQuiz(q)]);
    ya.add(t.x.id);
  }
  for (const f of C.puntosFlojos()) {
    if (grupos.length >= 10) break;
    const id = f.ver[0];
    const t = id && C.tarjeta(id);
    if (t && !ya.has(id) && (vista(id) || nuevosAca < 3)) { ya.add(id); grupos.push(vista(id) ? [ejercicioPara(t, 2)] : ensenar(t)); }
  }
  if (grupos.length < 6) {
    const vistas = [...C.MAZOS.frases.items, ...C.MAZOS.errores.items, ...C.MAZOS.conceptos.items].filter((x) => vista(x.id) && !ya.has(x.id));
    for (const x of shuffle(vistas).slice(0, 8 - grupos.length)) grupos.push([ejercicioPara(C.tarjeta(x.id), 2)]);
  }
  return shuffle(grupos).flat();
}

// Práctica de un mazo: vencidas + algunas nuevas.
export function leccionMazo(mazo) {
  const items = C.MAZOS[mazo].items.filter(C.desbloqueado);
  const venc = C.vencidasTodas().filter((t) => t.mazo === mazo).slice(0, 8);
  const nuevos = items.filter((x) => !vista(x.id)).slice(0, Math.min(4, cupoNuevos())).map((x) => C.tarjeta(x.id));
  const ej = [];
  nuevos.forEach((t) => { ej.push(intro(t)); ej.push(ejercicioPara(t, 0)); });
  ej.push(...shuffle([...venc.map((t) => ejercicioPara(t, 2)), ...nuevos.map((t) => ejercicioPara(t, 1))]));
  return ej;
}

// ---------- el reproductor de la lección ----------
const ELOGIOS = ["¡Bien!", "¡Excelente!", "¡Perfecto!", "¡Genial!", "¡Eso!", "¡Muy bien!", "¡Impecable!"];

export function correrLeccion(cont, ejerciciosIniciales, { alSalir, alTerminar, titulo = "" } = {}) {
  const cola = ejerciciosIniciales.filter(Boolean);
  const total = cola.length;
  let avance = 0, i = 0, combo = 0, maxCombo = 0, aciertos = 0, intentos = 0, errores = 0;
  const calificados = new Set();
  const t0 = Date.now();
  const rachaAntes = rachaActual(), hoyYaTenia = S.racha.ultimo === dayStr(), xpAntes = xpHoy();
  document.body.classList.add("en-leccion");

  if (!cola.length) {
    cont.innerHTML = `<div class="leccion vacia">${pato("feliz", "grande")}<h2>No hay nada para repasar ahora</h2><p class="sutil">Volvé más tarde o seguí con el camino.</p><button class="btn grande" data-l="salir">Volver</button></div>`;
    cont.onclick = (ev) => { if (ev.target.closest("[data-l=salir]")) alSalir?.(); };
    return;
  }

  const barra = () => `<div class="lec-barra"><div style="width:${Math.round((100 * avance) / total)}%"></div></div>`;
  const marco = (cuerpo, pie = "") => `<div class="leccion">
      <div class="lec-top"><button class="lec-x" data-l="salir" aria-label="Salir">${ic("x")}</button>${barra()}
        <div class="lec-combo ${combo >= 2 ? "visible" : ""}">${ic("fire")}<b>${combo}</b></div></div>
      <div class="lec-cuerpo entra">${cuerpo}</div>
      <div class="lec-pie">${pie}</div>
      <div class="hoja" id="hoja"></div>
    </div>`;

  const ej = () => cola[i];

  // Califica la tarjeta (o la pregunta) solo la primera vez que aparece en la lección.
  const registrar = (e, ok) => {
    const clave = e.id || e.quiz;
    if (!clave || calificados.has(clave)) return;
    calificados.add(clave);
    if (e.quiz) { respuestaQuiz(e.quiz, ok); return; }
    if (!vista(e.id)) contarNuevo(e.mazo);
    calificar(e.id, ok ? 1 : 0);
  };

  const render = () => {
    tts.parar();
    if (i >= cola.length) return terminar();
    const e = ej();
    if (e.tipo === "intro") return renderIntro(e);
    if (e.tipo === "mc") return renderMC(e);
    if (e.tipo === "armar") return renderArmar(e);
    if (e.tipo === "pares") return renderPares(e);
    i++; render();
  };

  const siguiente = () => { i++; render(); };

  // Hoja de feedback que sube desde abajo.
  const hoja = (ok, { correcta = "", detalle = "" } = {}) => {
    const h = cont.querySelector("#hoja");
    h.className = "hoja visible " + (ok ? "ok" : "mal");
    h.innerHTML = `<div class="hoja-tit">${ok ? ic("check-circle") : ic("x-circle")} ${ok ? ELOGIOS[(Math.random() * ELOGIOS.length) | 0] : "Casi…"}</div>
      ${!ok && correcta ? `<div class="hoja-sol"><small>Respuesta correcta</small><b>${esc(correcta)}</b></div>` : ""}
      ${detalle ? `<div class="hoja-det">${detalle}</div>` : ""}
      <button class="btn grande ${ok ? "verde" : "rojo"}" data-l="continuar">Continuar</button>`;
    cont.querySelector(".lec-pie").innerHTML = "";
  };

  const resultado = (e, ok, correctaTxt) => {
    intentos++;
    registrar(e, ok);
    if (ok) {
      aciertos++; combo++; avance++;
      maxCombo = Math.max(maxCombo, combo);
      sonido.ok(); vibrar(18);
      if (combo > 0 && combo % 5 === 0) { setTimeout(() => sonido.combo(combo), 250); cartel(`¡${combo} seguidas!`); }
    } else {
      errores++; combo = 0;
      sonido.mal(); vibrar([50, 40, 50]);
      if (!e.repetido) cola.push({ ...e, repetido: true, opciones: e.opciones && shuffle([...e.opciones]), banco: e.banco && shuffle([...e.banco]) });
      (e.explica || []).forEach(reforzar);
    }
    const barraEl = cont.querySelector(".lec-barra div");
    if (barraEl) barraEl.style.width = Math.round((100 * avance) / total) + "%";
    const comboEl = cont.querySelector(".lec-combo");
    if (comboEl) { comboEl.querySelector("b").textContent = combo; comboEl.classList.toggle("visible", combo >= 2); comboEl.classList.remove("pop"); void comboEl.offsetWidth; comboEl.classList.add("pop"); }
    let detalle = "";
    if (!ok) {
      if (e.exp) detalle += `<p>${fmt(e.exp)}</p>`;
      if (e.explica?.length) detalle += `<details class="hoja-mas"><summary>${ic("book-open")} Ver la explicación</summary>${e.explica.map(explicacionHTML).join("")}</details>`;
      detalle += `<p class="sutil">${ic("arrows-clockwise")} Vuelve al final de la lección.</p>`;
    } else if (e.exp && e.quiz) detalle = `<p>${fmt(e.exp)}</p>`;
    hoja(ok, { correcta: correctaTxt, detalle });
    if (e.vozDespues) tts.decir(e.vozDespues, { lang: "en" });
  };

  const cartel = (txt) => {
    const c = document.createElement("div");
    c.className = "cartel-combo";
    c.innerHTML = `${ic("fire")} ${esc(txt)}`;
    cont.querySelector(".leccion")?.appendChild(c);
    setTimeout(() => c.remove(), 1600);
  };

  // --- presentación de algo nuevo
  const renderIntro = (e) => {
    const t = C.tarjeta(e.id);
    const x = t.x;
    let cuerpo = `<div class="nuevo-tag">${ic("sparkle")} Nuevo</div>`;
    if (t.mazo === "frases") cuerpo += `<h2 class="ej-tit">Frase nueva</h2><div class="intro-card"><div class="intro-en">${esc(x.en)} ${botonVoz(x.en)}</div><div class="intro-es">${esc(x.es)}</div><div class="intro-ej">${esc(x.ex)} ${botonVoz(x.ex)}<br><span class="sutil">${esc(x.exEs)}</span></div></div>`;
    else if (t.mazo === "errores") cuerpo += `<h2 class="ej-tit">Error típico</h2><div class="intro-card"><p class="sutil">Querés decir: <b>${esc(x.es)}</b></p><p class="incorrecto">${ic("x-circle")} ${esc(x.mal)}</p><p class="correcto">${ic("check-circle")} ${esc(x.bien)} ${botonVoz(primera(x.bien))}</p><p>${esc(x.por)}</p></div>`;
    else cuerpo += `<h2 class="ej-tit">${esc(x.q)}</h2><div class="intro-card concepto">${fmt(x.a)}<details class="en-ingles"><summary>${ic("headphones")} En inglés</summary><p><b>${esc(x.qen)}</b></p><p>${esc(x.en)}</p>${botonVoz(x.en, "en", "Escuchar")}</details></div>`;
    cont.innerHTML = marco(cuerpo, `<button class="btn grande" data-l="entendido">Entendido</button>`);
    if (t.mazo === "frases") tts.decir(x.en, { lang: "en" });
  };

  // --- opción múltiple: se responde al tocar
  const renderMC = (e) => {
    const cuerpo = `<h2 class="ej-tit">${esc(e.titulo)}</h2><div class="ej-prompt">${e.prompt}</div>
      <div class="ops">${e.opciones.map((o, k) => `<button class="op" data-l="op" data-k="${k}" style="--d:${k * 50}ms"><span class="op-n">${k + 1}</span><span>${fmt(o)}</span></button>`).join("")}</div>`;
    cont.innerHTML = marco(cuerpo);
    if (e.voz) tts.decir(e.voz, { lang: "en" });
  };

  // --- armar la frase tocando palabras
  let armado = [];
  const renderArmar = (e) => {
    armado = [];
    const cuerpo = `<h2 class="ej-tit">${esc(e.titulo)}</h2><div class="ej-prompt">${e.prompt}</div>
      <div class="armar-linea" id="linea"></div>
      <div class="armar-banco">${e.banco.map((w, k) => `<button class="ficha" data-l="ficha" data-k="${k}" style="--d:${k * 30}ms">${esc(w)}</button>`).join("")}</div>`;
    cont.innerHTML = marco(cuerpo, `<button class="btn grande" data-l="comprobar" disabled>Comprobar</button>`);
  };
  const pintarLinea = () => {
    const e = ej();
    cont.querySelector("#linea").innerHTML = armado.map((k, pos) => `<button class="ficha puesta" data-l="quitar" data-pos="${pos}">${esc(e.banco[k])}</button>`).join("");
    cont.querySelectorAll(".armar-banco .ficha").forEach((b) => b.classList.toggle("usada", armado.includes(Number(b.dataset.k))));
    const c = cont.querySelector("[data-l=comprobar]");
    if (c) c.disabled = !armado.length;
  };

  // --- unir pares
  let parSel = null, paresHechos = 0, paresMal = 0;
  const renderPares = (e) => {
    parSel = null; paresHechos = 0; paresMal = 0;
    const izq = shuffle(e.pares.map((p, k) => ({ t: p[0], k })));
    const der = shuffle(e.pares.map((p, k) => ({ t: p[1], k })));
    const cuerpo = `<h2 class="ej-tit">${esc(e.titulo)}</h2><div class="pares">
      <div>${izq.map((p) => `<button class="par" data-l="par" data-lado="i" data-k="${p.k}">${esc(p.t)}</button>`).join("")}</div>
      <div>${der.map((p) => `<button class="par es" data-l="par" data-lado="d" data-k="${p.k}">${esc(p.t)}</button>`).join("")}</div></div>`;
    cont.innerHTML = marco(cuerpo);
  };

  // --- final
  const terminar = () => {
    const perfecta = errores === 0;
    const xp = 10 + aciertos * 2 + (perfecta ? 5 : 0) + Math.floor(maxCombo / 5) * 3;
    addXP(xp);
    const seg = Math.round((Date.now() - t0) / 1000);
    const precision = intentos ? Math.round((100 * aciertos) / intentos) : 100;
    const meta = S.cfg.metaXP || 30, hoy = xpHoy();
    const extendioRacha = !hoyYaTenia;
    const r = 34, circ = 2 * Math.PI * r;
    const frac = (v) => Math.min(1, v / meta);
    cont.innerHTML = `<div class="leccion fin">
      <div class="fin-pato">${pato("feliz", "salta")}</div>
      <h1 class="fin-tit">${perfecta ? "¡Lección perfecta!" : "¡Lección completa!"}</h1>
      <div class="fin-stats">
        <div class="fin-stat oro"><small>XP</small><b>${ic("lightning")}<span id="xp-cuenta">0</span></b></div>
        <div class="fin-stat verde"><small>Precisión</small><b>${ic("target")}${precision}%</b></div>
        <div class="fin-stat azul"><small>Tiempo</small><b>${ic("timer")}${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, "0")}</b></div>
      </div>
      ${maxCombo >= 3 ? `<p class="fin-combo">${ic("fire")} Mejor combo: <b>${maxCombo}</b> seguidas</p>` : ""}
      <div class="fin-meta">
        <svg viewBox="0 0 80 80" class="anillo"><circle cx="40" cy="40" r="${r}" class="anillo-fondo"/><circle cx="40" cy="40" r="${r}" class="anillo-valor" stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - frac(xpAntes))}" id="anillo"/></svg>
        <div><b>Meta diaria</b><br><span class="sutil">${Math.min(hoy, meta)} / ${meta} XP${hoy >= meta ? " · ¡cumplida!" : ""}</span></div>
      </div>
      ${extendioRacha ? `<div class="fin-racha">${ic("fire", "llama")}<div><b>¡${rachaActual()} día${rachaActual() > 1 ? "s" : ""} de racha!</b><br><span class="sutil">${rachaAntes ? "Sumaste un día más." : "Empezaste una racha nueva."} Volvé mañana para no perderla.</span></div></div>` : ""}
      <button class="btn grande" data-l="fin">Continuar</button>
    </div>`;
    sonido.fin(); vibrar([30, 60, 30]);
    confeti();
    contarHasta(cont.querySelector("#xp-cuenta"), xp);
    requestAnimationFrame(() => setTimeout(() => { const a = cont.querySelector("#anillo"); if (a) a.style.strokeDashoffset = circ * (1 - frac(hoy)); }, 300));
  };

  cont.onclick = (ev) => {
    const el = ev.target.closest("[data-l]");
    if (!el) return;
    const accion = el.dataset.l;
    const e = ej();
    if (accion === "salir") {
      if (i === 0 || i >= cola.length || confirm("¿Salir de la lección? Lo que respondiste hasta ahora queda guardado.")) { tts.parar(); alSalir?.(); }
      return;
    }
    if (accion === "fin") { tts.parar(); alTerminar?.(); return; }
    if (accion === "continuar") { sonido.tap(); siguiente(); return; }
    if (accion === "entendido") { sonido.tap(); avance++; siguiente(); return; }
    if (accion === "op") {
      if (cont.querySelector(".ops.respondida")) return;
      const k = Number(el.dataset.k);
      const ok = e.opciones[k] === e.correcta;
      const ops = cont.querySelector(".ops");
      ops.classList.add("respondida");
      el.classList.add(ok ? "ok" : "mal");
      if (!ok) ops.querySelectorAll(".op").forEach((b) => { if (e.opciones[Number(b.dataset.k)] === e.correcta) b.classList.add("era"); });
      resultado(e, ok, ok ? "" : e.correcta.replace(/[`*]/g, ""));
      return;
    }
    if (accion === "ficha") {
      const k = Number(el.dataset.k);
      if (armado.includes(k)) return;
      sonido.tap();
      armado.push(k);
      pintarLinea();
      return;
    }
    if (accion === "quitar") { sonido.tap(); armado.splice(Number(el.dataset.pos), 1); pintarLinea(); return; }
    if (accion === "comprobar") {
      const dicho = armado.map((k) => e.banco[k]).join(" ");
      const ok = norm(dicho) === norm(e.objetivo.join(" "));
      cont.querySelector("#linea").classList.add(ok ? "ok" : "mal");
      cont.querySelectorAll(".ficha").forEach((b) => (b.disabled = true));
      resultado(e, ok, ok ? "" : e.objetivo.join(" "));
      return;
    }
    if (accion === "par") {
      if (el.classList.contains("hecho")) return;
      if (!parSel || parSel.dataset.lado === el.dataset.lado) {
        parSel?.classList.remove("sel");
        parSel = el;
        el.classList.add("sel");
        sonido.tap();
        if (el.dataset.lado === "i") tts.decir(el.textContent, { lang: "en" });
        return;
      }
      const a = parSel, b = el;
      parSel = null;
      a.classList.remove("sel");
      if (a.dataset.k === b.dataset.k) {
        [a, b].forEach((x) => { x.classList.add("hecho"); x.disabled = true; });
        sonido.ok(); vibrar(15);
        paresHechos++;
        if (paresHechos === e.pares.length) { avance++; aciertos++; intentos++; combo++; maxCombo = Math.max(maxCombo, combo); setTimeout(() => hoja(true, { detalle: paresMal ? `<p class="sutil">${paresMal} error${paresMal > 1 ? "es" : ""} en el camino.</p>` : "" }), 350); }
      } else {
        paresMal++;
        sonido.mal(); vibrar([40, 30, 40]);
        [a, b].forEach((x) => { x.classList.add("error"); setTimeout(() => x.classList.remove("error"), 450); });
      }
    }
  };

  render();
}
