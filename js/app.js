import { $, $$, esc, fmt, shuffle, dayStr, addDays, toast, wordCount } from "./util.js";
import { S, save, addXP, rachaActual, xpHoy, calificar, vista, contarNuevo, bloqueHecho, toggleBloque, exportar, importar, reiniciar, aprendida, reforzar, respuestaQuiz, diario } from "./store.js";
import * as tts from "./tts.js";
import * as player from "./player.js";
import * as C from "./content.js";
import { RUTINA, PROYECTO, RECURSOS, CONSEJOS_LISTENING } from "./data/plan.js";
import { TABLAS } from "./data/sql.js";
import { ic } from "./icons.js";
import { pato } from "./pato.js";
import * as L from "./leccion.js";
import { sonido, vibrar } from "./sfx.js";

const view = $("#view");
let limpiezas = [];
let acciones = {};
const alSalir = (fn) => limpiezas.push(fn);

// ---------------- Router ----------------
const RUTAS = [
  [/^\/?$|^\/hoy$/, vHoy, "hoy"],
  [/^\/seguir$/, () => { location.hash = "#/hoy"; }, "hoy"],
  [/^\/leccion$/, vLeccion, "hoy"],
  [/^\/audio$/, vAudio, "audio"],
  [/^\/practicar$/, vPracticar, "practicar"],
  [/^\/tarjetas\/(\w+)$/, vTarjetas, "practicar"],
  [/^\/quiz$/, vQuiz, "practicar"],
  [/^\/jefe$/, vJefe, "practicar"],
  [/^\/dialogos$/, vDialogos, "practicar"],
  [/^\/dialogo\/([\w-]+)$/, vDialogo, "practicar"],
  [/^\/speaking$/, vSpeakingLista, "practicar"],
  [/^\/speaking\/([\w-]+)$/, vSpeaking, "practicar"],
  [/^\/sql$/, vSqlLista, "sql"],
  [/^\/sql\/sandbox$/, vSandbox, "sql"],
  [/^\/sql\/([\w-]+)$/, vSql, "sql"],
  [/^\/mas$/, vMas, "mas"],
  [/^\/mas\/mapa$/, vMapa, "mas"],
  [/^\/mas\/proyecto$/, vProyecto, "mas"],
  [/^\/mas\/progreso$/, vProgreso, "mas"],
  [/^\/mas\/recursos$/, vRecursos, "mas"],
  [/^\/mas\/rutina$/, vRutina, "mas"],
  [/^\/mas\/ajustes$/, vAjustes, "mas"],
];

function parseHash() {
  const h = location.hash.replace(/^#/, "") || "/hoy";
  const [path, qs] = h.split("?");
  return { path, params: Object.fromEntries(new URLSearchParams(qs || "")) };
}

let salirNegro = null;

function router() {
  salirNegro?.();
  limpiezas.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
  limpiezas = [];
  acciones = {};
  const { path, params } = parseHash();
  for (const [re, fn, tab] of RUTAS) {
    const m = path.match(re);
    if (m) {
      $$("#nav a").forEach((a) => a.classList.toggle("activo", a.dataset.tab === tab));
      view.innerHTML = "";
      fn(params, ...m.slice(1));
      window.scrollTo(0, 0);
      actualizarChips();
      return;
    }
  }
  location.hash = "#/hoy";
}

view.addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-act]");
  if (!el || !view.contains(el)) return;
  const fn = acciones[el.dataset.act];
  if (fn) { ev.preventDefault(); fn(el, ev); }
});

$$("#nav [data-ic]").forEach((s) => { s.innerHTML = ic(s.dataset.ic); });

function actualizarChips() {
  $("#chip-racha").innerHTML = ic("fire") + "<b>" + rachaActual() + "</b>";
  $("#chip-xp").innerHTML = ic("lightning") + "<b>" + xpHoy() + "</b><small>/" + (S.cfg.metaXP || 30) + "</small>";
}
window.addEventListener("xp", (e) => {
  actualizarChips();
  const chip = $("#chip-xp");
  chip.classList.remove("pop"); void chip.offsetWidth; chip.classList.add("pop");
  const b = document.createElement("div");
  b.className = "xp-flotante";
  b.textContent = "+" + e.detail + " XP";
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 1300);
});

const h = (html) => { view.insertAdjacentHTML("beforeend", html); };
const volver = (href, txt = "Volver") => `<a class="volver" href="${href}">${ic("arrow-left")} ${txt}</a>`;
// Fila con ícono de color: el bloque básico de las listas.
const fila = (href, icono, color, titulo, sub = "", extra = "", clase = "") =>
  `<a class="card fila ${clase}" href="${href}"><span class="ico-c ${color}">${ic(icono)}</span><span class="fila-txt"><b>${titulo}</b>${sub ? `<span class="sutil">${sub}</span>` : ""}</span>${extra}</a>`;
const barra = (v, max) => `<div class="barra"><div style="width:${max ? Math.min(100, (100 * v) / max) : 0}%"></div></div>`;
const nivelActual = () => C.NIVELES.find((n) => n.n === S.nivel) || C.NIVELES[C.NIVELES.length - 1];

const botonVoz = L.botonVoz;
function accionVoz() {
  acciones.voz = (el) => { player.pausar(); tts.decir(el.dataset.txt, { lang: el.dataset.lang, rate: Number(el.dataset.rate) || 1 }); };
}

// ---------------- AYUDA EN EL MOMENTO ----------------
const explicacionHTML = L.explicacionHTML;
// Bloque «Para entenderlo»: muestra la explicación y agenda la tarjeta para mañana.
function ayudaHTML(ids, titulo = "Para entenderlo") {
  if (!ids.length) return "";
  ids.forEach(reforzar);
  return `<section class="card ayuda"><b>${ic("book-open")} ${titulo}</b>${ids.map(explicacionHTML).join("")}
    <p class="sutil">Esta explicación vuelve mañana en tus repasos para que se te fije.</p></section>`;
}
const volverA = (params, def) => (params.seguir ? volver("#/hoy", "Camino") : volver(def));
const botonSeguir = `<a class="btn grande" href="#/hoy">${ic("map-trifold")} Seguir el camino</a>`;

// ---------------- HOY: el camino ----------------
const ICONO_NODO = { frases: "chat-circle-text", errores: "warning-octagon", conceptos: "cpu", sql: "database", dialogo: "chats", speaking: "microphone", jefe: "crown" };
const hrefNodo = (nd) => ({ leccion: `#/leccion?nodo=${nd.id}`, sql: `#/sql/${nd.ref}?seguir=1`, dialogo: `#/dialogo/${nd.ref}?seguir=1`, speaking: `#/speaking/${nd.ref}?seguir=1`, jefe: "#/jefe" })[nd.tipo];
const verboNodo = (nd, hecho) => (hecho ? (nd.tipo === "leccion" ? "Practicar de nuevo" : "Hacer de nuevo") : { leccion: "Empezar", sql: "Resolver", dialogo: "Escuchar", speaking: "Hablar", jefe: "Desafiar" }[nd.tipo]);
const tipoNodo = (nd) => (nd.tipo === "leccion" ? { frases: "Lección · frases", errores: "Lección · errores típicos", conceptos: "Lección · conceptos" }[nd.mazo] : { sql: "Ejercicio SQL", dialogo: "Diálogo", speaking: "Speaking", jefe: "Jefe" }[nd.tipo]);

function vHoy() {
  const niv = nivelActual();
  const meta = S.cfg.metaXP || 30, hoy = xpHoy(), racha = rachaActual();
  const actual = C.nodoActual();
  const venc = C.vencidasTodas().length + C.quizParaRepasar().length;
  const sqlRep = C.EJERCICIOS.filter((x) => C.desbloqueado(x) && C.sqlEstado(x.id) === "repasar" && S.sql[x.id].fecha !== dayStr());
  const flojos = C.puntosFlojos();
  const saludo = hoy >= meta ? "¡Meta de hoy cumplida!" : racha ? `¡${racha} día${racha > 1 ? "s" : ""} de racha!` : "¡Arranquemos!";
  const recien = sessionStorage.getItem("recien");
  sessionStorage.removeItem("recien");

  h(`<section class="hero">
      <div class="hero-pato">${pato(hoy >= meta ? "feliz" : "normal", "flota")}</div>
      <div class="hero-txt">
        <small>Nivel ${niv.n} de 6</small>
        <h2>${saludo}</h2>
        <div class="meta"><div class="meta-barra"><div style="width:${Math.min(100, (100 * hoy) / meta)}%"></div></div><span>${ic("lightning")} ${Math.min(hoy, meta)}/${meta}</span></div>
      </div>
    </section>
    ${actual ? `<a class="btn grande empezar" href="${hrefNodo(actual)}"><span>${ic("play")} ${verboNodo(actual, false)}</span><small>${esc(actual.titulo)}</small></a>` : ""}
    <div class="dos">
      <a class="btn secundario" href="#/leccion?repaso=1">${ic("arrows-clockwise")} Repaso${venc ? ` <span class="pill">${venc}</span>` : ""}</a>
      <a class="btn secundario" href="#/audio?p=mezcla">${ic("headphones")} Audio</a>
    </div>
    ${sqlRep.length ? fila(`#/sql/${sqlRep[0].id}?seguir=1`, "database", "oro", `${sqlRep.length} ejercicio${sqlRep.length > 1 ? "s" : ""} SQL para repetir`, "Sin pista ni solución, para que cuenten para el jefe") : ""}
    ${flojos.length ? `<details class="card flojos-hoy"><summary><span class="ico-c rosa">${ic("target")}</span><span class="fila-txt"><b>Tus puntos flojos</b><span class="sutil">${flojos.length} tema${flojos.length > 1 ? "s" : ""} para reforzar · tocá para ver</span></span></summary>${flojosHTML(flojos.slice(0, 5))}
      <a class="btn secundario" href="#/leccion?repaso=1">${ic("barbell")} Practicarlos ahora</a></details>` : ""}
    <div class="camino" id="camino"></div>`);

  const cam = $("#camino");
  const nodos = C.camino(S.nivel);
  let html = "", unidad = 0;
  nodos.forEach((nd, k) => {
    if (k % 7 === 0) {
      unidad++;
      const temas = nodos.slice(k, k + 7).filter((x) => x.tipo === "leccion" && x.mazo === "conceptos").map((x) => C.tarjeta(x.items[0]).x.q.split(":")[0]);
      html += `<div class="unidad u${unidad % 4}"><small>Unidad ${unidad}</small><b>${esc(temas.join(" · ") || "Inglés para entrevistas")}</b></div>`;
    }
    const est = C.estadoNodo(nd);
    const esActual = nd === actual;
    const bloq = !est.hecho && !esActual && !(est.progreso > 0); // lo empezado (aunque sea por otro lado) queda abierto
    const x = Math.round(Math.sin(k * 0.85) * 72);
    const icono = ICONO_NODO[nd.tipo === "leccion" ? nd.mazo : nd.tipo];
    const anillo = nd.tipo === "leccion" && est.progreso > 0 && !est.hecho ? `<svg class="nodo-anillo" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" pathLength="100" stroke-dasharray="${est.progreso * 100} 100"/></svg>` : "";
    const clases = ["nodo", `t-${nd.tipo === "leccion" ? nd.mazo : nd.tipo}`, est.hecho ? "hecho" : "", esActual ? "actual" : "", bloq ? "bloq" : "", est.repasar ? "repasar" : "", recien === nd.id ? "recien" : ""].join(" ");
    html += `<div class="nodo-fila" style="--x:${x}px">
      ${esActual ? `<div class="nodo-globo">${recien ? "¡Desbloqueado!" : "Empezar"}</div>` : ""}
      <button class="${clases}" data-act="nodo" data-id="${nd.id}" aria-label="${esc(nd.titulo)}">${anillo}${ic(bloq ? "lock-simple" : est.hecho && nd.tipo !== "jefe" ? "check" : icono)}</button>
    </div>`;
  });
  cam.innerHTML = html;

  const pop = (el, nd) => {
    $$(".nodo-pop").forEach((p) => p.remove());
    const est = C.estadoNodo(nd);
    const div = document.createElement("div");
    div.className = "nodo-pop " + `t-${nd.tipo === "leccion" ? nd.mazo : nd.tipo}`;
    div.innerHTML = `<small>${tipoNodo(nd)}${est.repasar ? " · para repetir sin ayuda" : ""}</small><b>${esc(nd.titulo)}</b><p>${esc(nd.sub || "")}</p>
      <a class="btn grande blanco" href="${hrefNodo(nd)}">${verboNodo(nd, est.hecho)}${nd.tipo === "leccion" ? ` <small>+XP</small>` : ""}</a>`;
    el.closest(".nodo-fila").after(div);
  };
  acciones.nodo = (el) => {
    const nd = nodos.find((x) => x.id === el.dataset.id);
    if (el.classList.contains("bloq")) {
      sonido.mal(); vibrar(30);
      el.classList.remove("tiembla"); void el.offsetWidth; el.classList.add("tiembla");
      toast("Completá los anteriores para desbloquearlo");
      return;
    }
    sonido.tap();
    const abierto = el.closest(".nodo-fila").nextElementSibling?.classList.contains("nodo-pop");
    if (abierto) { $$(".nodo-pop").forEach((p) => p.remove()); return; }
    pop(el, nd);
  };

  const elActual = cam.querySelector(".nodo.actual");
  if (recien && elActual) {
    setTimeout(() => { elActual.scrollIntoView({ block: "center", behavior: "smooth" }); sonido.subir(); }, 350);
  } else if (elActual && elActual.getBoundingClientRect().top > innerHeight - 120) {
    setTimeout(() => elActual.scrollIntoView({ block: "center" }), 50);
  }
  if (deferredInstall) h(`<button class="btn grande secundario" data-act="instalar">${ic("download-simple")} Instalar la app</button>`);
  acciones.instalar = async () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; router(); } };
  accionVoz();
}

// Lista de puntos flojos; cada uno se despliega con su explicación, sin cambiar de pantalla.
function flojosHTML(lista) {
  return lista.map((f) => `<details class="flojo"><summary><span class="ico-c chico rosa">${ic(f.icono)}</span><span class="fila-txt"><b>${esc(f.titulo)}</b><span class="sutil">${esc(f.detalle)}</span></span></summary>
    ${f.correcta ? `<p class="correcto">${ic("check-circle")} ${fmt(f.correcta)}</p>${f.exp ? `<p class="sutil">${fmt(f.exp)}</p>` : ""}` : ""}
    ${f.ver.map(explicacionHTML).join("")}</details>`).join("");
}

// ---------------- LECCIÓN ----------------
function vLeccion(params) {
  accionVoz();
  player.pausar();
  let ejercicios = [], nodo = null, salida = "#/hoy";
  if (params.nodo) { nodo = C.buscarNodo(params.nodo); if (nodo?.tipo === "leccion") ejercicios = L.leccionNodo(nodo); }
  else if (params.repaso) ejercicios = L.leccionRepaso();
  else if (params.mazo && C.MAZOS[params.mazo]) { ejercicios = L.leccionMazo(params.mazo); salida = "#/practicar"; }
  alSalir(() => { document.body.classList.remove("en-leccion"); view.onclick = null; tts.parar(); });
  L.correrLeccion(view, ejercicios, {
    alSalir: () => { location.hash = salida; },
    alTerminar: () => { if (nodo && C.estadoNodo(nodo).hecho) sessionStorage.setItem("recien", nodo.id); location.hash = salida; },
  });
}

// ---------------- AUDIO ----------------
function vAudio(params) {
  if (!tts.soportado()) {
    h(`<section class="card aviso">Tu navegador no tiene síntesis de voz. Abrí la app en Chrome para Android.</section>`);
    return;
  }
  if (params.p && C.PROGRAMAS[params.p] && (player.P.titulo !== C.PROGRAMAS[params.p].nombre || player.P.idx >= player.P.items.length) && !player.P.sonando) {
    player.cargar(C.PROGRAMAS[params.p].nombre, C.armarPrograma(params.p));
  }

  h(`<section id="reproductor" class="card reproductor"></section>
  <div class="velocidad">
    <span>Velocidad del inglés:</span>
    ${[0.75, 0.9, 1, 1.15, 1.3].map((r) => `<button class="chip ${Math.abs(S.cfg.rate - r) < 0.01 ? "activo" : ""}" data-act="rate" data-r="${r}">${r}×</button>`).join("")}
  </div>
  <h2 class="titulo-seccion">Programas</h2>
  ${Object.entries(C.PROGRAMAS).map(([id, p]) => `<button class="card programa" data-act="cargar" data-p="${id}">
      <span class="ico-c ${p.color}">${ic(p.icono)}</span>
      <span class="fila-txt"><b>${esc(p.nombre)} <small>${p.min}</small></b><span class="sutil">${esc(p.desc)}</span></span>
    </button>`).join("")}
  <p class="sutil nota">${ic("lightbulb")} La voz se corta si se apaga la pantalla. Usá <b>Pantalla negra</b>: la pantalla queda encendida pero negra (gasta muy poca batería) y los toques accidentales en el bolsillo no hacen nada.</p>`);

  const pintar = () => {
    const P = player.P;
    const el = $("#reproductor");
    if (!el) return;
    if (!P.items.length) {
      el.innerHTML = `<p class="sutil">Elegí un programa de abajo para empezar.</p>`;
      return;
    }
    const item = P.items[Math.min(P.idx, P.items.length - 1)];
    el.innerHTML = `
      <small>${esc(P.titulo)} · parte ${Math.min(P.idx + 1, P.items.length)}/${P.items.length}</small>
      <div class="ahora"><b>${esc(item?.titulo || "")}</b></div>
      <div class="paso ${P.pasoHtml ? "con-codigo" : ""}">${P.pasoHtml || esc(P.paso || "")}</div>
      <div id="barra-tiempo">${barra(0, 1)}</div>
      <div class="tiempos"><span id="t-actual">0:00</span><span id="t-total">0:00</span></div>
      <div class="controles">
        <button data-act="ant" aria-label="Comienzo de la parte o parte anterior">${ic("skip-back")}</button>
        <button class="salto" data-act="atras10" aria-label="Retroceder 10 segundos">${ic("arrow-counter-clockwise")}<small>10</small></button>
        <button class="play" data-act="play" aria-label="Reproducir o pausar">${ic(P.sonando ? "pause" : "play")}</button>
        <button class="salto" data-act="adelante10" aria-label="Adelantar 10 segundos">${ic("arrow-clockwise")}<small>10</small></button>
        <button data-act="sig" aria-label="Parte siguiente">${ic("skip-forward")}</button>
      </div>
      <div class="controles chicos">
        <button data-act="negro">${ic("moon")} Pantalla negra</button>
      </div>`;
    pintarTiempo();
  };
  const mmss = (ms) => { const t = Math.round(ms / 1000); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
  const pintarTiempo = () => {
    const a = $("#t-actual"), t = $("#t-total"), b = $("#barra-tiempo");
    if (!a) return;
    const { actual, total } = player.tiempo();
    a.textContent = mmss(actual);
    t.textContent = "≈ " + mmss(total);
    b.innerHTML = barra(actual, total);
  };
  pintar();
  alSalir(player.alCambiar(pintar));
  const relojUI = setInterval(() => { if (player.P.sonando) pintarTiempo(); }, 1000);
  alSalir(() => clearInterval(relojUI));

  acciones.cargar = (el) => {
    const id = el.dataset.p;
    player.cargar(C.PROGRAMAS[id].nombre, C.armarPrograma(id));
    if (!player.P.items.length) { toast("No hay contenido desbloqueado para este programa todavía."); return; }
    player.reproducir();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  acciones.play = () => player.alternar();
  acciones.sig = () => player.siguiente();
  acciones.ant = () => player.anterior();
  acciones.atras10 = () => player.mover(-10000);
  acciones.adelante10 = () => player.mover(10000);
  acciones.negro = () => pantallaNegra();
  acciones.rate = (el) => {
    S.cfg.rate = Number(el.dataset.r);
    save();
    $$(".velocidad .chip").forEach((c) => c.classList.toggle("activo", c === el));
    if (player.P.sonando) player.aplicarVelocidad();
    else tts.decir("This is the new speed.", { lang: "en" });
  };
}

function pantallaNegra() {
  const ov = document.createElement("div");
  ov.id = "negro";
  ov.innerHTML = `<div class="zona-salir">mantené apretado para salir</div>
    <div class="zonas"><div data-z="ant">${ic("skip-back")}</div><div data-z="play">${ic("play")}${ic("pause")}</div><div data-z="sig">${ic("skip-forward")}</div></div>
    <div class="zonas zonas-salto"><div data-z="atras10">${ic("arrow-counter-clockwise")} 10</div><div data-z="adelante10">10 ${ic("arrow-clockwise")}</div></div>
    <div class="texto-negro"></div>
    <div class="pista-negro">Mantené apretado cualquier zona para usarla</div>`;
  document.body.appendChild(ov);
  document.documentElement.requestFullscreen?.().catch(() => {});
  const txt = ov.querySelector(".texto-negro");
  const pintar = () => { txt.textContent = (player.P.sonando ? "" : "(en pausa) ") + (player.P.paso || ""); };
  pintar();
  const quitar = player.alCambiar(pintar);
  let timer = null, objetivo = null;
  const salir = (desdeAtras) => {
    if (!ov.isConnected) return;
    salirNegro = null;
    window.removeEventListener("popstate", alAtras);
    quitar();
    ov.remove();
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    if (desdeAtras !== true && history.state?.negro) history.back();
  };
  // El botón «atrás» de Android cierra la pantalla negra en vez de cambiar de pantalla.
  const alAtras = () => salir(true);
  history.pushState({ negro: true }, "", location.href);
  window.addEventListener("popstate", alAtras);
  salirNegro = () => salir(true);
  const empezar = (ev) => {
    const z = ev.target.closest("[data-z]");
    objetivo = ev.target.closest(".zona-salir") ? "salir" : z?.dataset.z;
    if (!objetivo) return;
    const el = ev.target.closest("[data-z], .zona-salir");
    el.classList.add("presionado");
    timer = setTimeout(() => {
      el.classList.remove("presionado");
      navigator.vibrate?.(40);
      if (objetivo === "salir") salir();
      else if (objetivo === "play") player.alternar();
      else if (objetivo === "sig") player.siguiente();
      else if (objetivo === "ant") player.anterior();
      else if (objetivo === "atras10") player.mover(-10000);
      else if (objetivo === "adelante10") player.mover(10000);
      objetivo = null;
    }, 650);
  };
  const cancelar = () => { clearTimeout(timer); $$(".presionado", ov).forEach((e) => e.classList.remove("presionado")); };
  ov.addEventListener("pointerdown", empezar);
  ov.addEventListener("pointerup", cancelar);
  ov.addEventListener("pointercancel", cancelar);
  ov.addEventListener("pointerleave", cancelar);
  ov.addEventListener("contextmenu", (e) => e.preventDefault());
}

// ---------------- PRACTICAR ----------------
function vPracticar() {
  const venc = C.vencidasTodas().length + C.quizParaRepasar().length;
  h(`<h2 class="titulo-seccion">Practicar</h2>
    ${fila("#/leccion?repaso=1", "arrows-clockwise", "morado", "Repaso inteligente", "Lo que toca repasar, lo que fallaste y tus puntos flojos", venc ? `<span class="badge">${venc}</span>` : "", "destacada")}
    <h3 class="sub-seccion">Por tema</h3>`);
  for (const [id, m] of Object.entries(C.MAZOS)) {
    const e = C.estadoMazo(id);
    h(`<a class="card fila mazo" href="#/leccion?mazo=${id}"><span class="ico-c ${m.color}">${ic(m.icono)}</span>
      <span class="fila-txt"><b>${esc(m.nombre)}</b><span class="sutil">${e.aprendidas}/${e.total} aprendidas · ${e.vencidas} para repasar</span>${barra(e.aprendidas, e.total)}</span>
      ${e.vencidas ? `<span class="badge">${e.vencidas}</span>` : ""}</a>`);
  }
  const req = C.requisitosJefe(S.nivel);
  h(`<h3 class="sub-seccion">Más práctica</h3>
    ${fila("#/quiz", "question", "azul", "Quiz", "10 preguntas rápidas, con una mano")}
    ${fila("#/dialogos", "chats", "oro", "Diálogos", "Listening con situaciones reales de trabajo")}
    ${fila("#/speaking", "microphone", "verde", "Speaking", "Hablá y medí tus palabras por minuto")}
    ${fila("#/jefe", "crown", "oro", `Jefe del nivel ${S.nivel}`, req.listo ? "¡Estás listo para el desafío!" : "Completá los requisitos para desafiarlo", "", req.listo ? "brilla" : "")}`);
}

function vTarjetas(params, mazo) {
  location.hash = "#/leccion?mazo=" + mazo;
}

// ---------------- QUIZ ----------------
function vQuiz(params) {
  const temas = { "": "Todo", sql: "SQL", rest: "HTTP/REST", java: "Java", spring: "Spring", conc: "Concurrencia", en: "Inglés", devops: "DevOps", sec: "Seguridad", git: "Git", arq: "Arquitectura" };
  const disponibles = Object.keys(temas).filter((t) => !t || C.QUIZ.some((q) => q.tema === t && C.desbloqueado(q) && C.quizEnsenado(q)));
  h(volver("#/practicar") + `<h2 class="titulo-seccion">Quiz</h2>
    <div class="chips">${disponibles.map((t) => `<button class="chip ${(params.tema || "") === t ? "activo" : ""}" data-act="tema" data-t="${t}">${temas[t]}</button>`).join("")}</div>
    <div id="quiz"></div>`);
  acciones.tema = (el) => { location.hash = "#/quiz" + (el.dataset.t ? "?tema=" + el.dataset.t : ""); };
  correrQuiz($("#quiz"), C.sesionQuiz(params.tema || null), (ok, total) => {
    addXP(ok * 5);
    return `<p>Ganaste ${ok * 5} XP.</p><a class="btn grande" href="#/quiz${params.tema ? "?tema=" + params.tema : ""}" data-act="otra">Otra ronda</a>`;
  });
  acciones.otra = () => router();
}

function correrQuiz(cont, preguntas, alFinal, alTerminar) {
  let i = 0, ok = 0, respondida = false, ops = [], acerto = false;
  if (!preguntas.length) { cont.innerHTML = `<p class="sutil">Todavía no aprendiste nada de este tema. Avanzá en el camino: cada tema que aprendés suma sus preguntas acá.</p>`; return; }
  const render = () => {
    if (i >= preguntas.length && alTerminar) { alTerminar(ok); return; }
    if (i >= preguntas.length) {
      const pct = Math.round((100 * ok) / preguntas.length);
      cont.innerHTML = `<section class="card centro"><div class="fin-pato chico">${pato(pct >= 80 ? "feliz" : pct >= 50 ? "normal" : "triste")}</div>
        <h3>${ok} / ${preguntas.length} correctas</h3>${alFinal(ok, preguntas.length)}</section>`;
      return;
    }
    const q = preguntas[i];
    if (!respondida) ops = shuffle(q.ops.map((t, k) => ({ t, ok: k === 0 })));
    cont.innerHTML = `${alTerminar ? "" : `<div class="progreso-sesion">${i + 1} / ${preguntas.length}</div>`}
      <section class="card"><div class="pregunta">${fmt(q.q)}</div>
      ${q.tema === "en" ? botonVoz(q.q.replace(/^.*?"(.*)".*$/, "$1")) : ""}
      <div class="opciones">${ops.map((o, k) => `<button class="opcion ${respondida ? (o.ok ? "ok" : o.elegida ? "mal" : "") : ""}" data-act="op" data-k="${k}" ${respondida ? "disabled" : ""}>${fmt(o.t)}</button>`).join("")}</div>
      ${respondida ? `<p class="explicacion">${fmt(q.exp || "")}</p>` : ""}
      </section>
      ${respondida && !acerto ? ayudaHTML(C.ayudaQuiz(q)) + `<p class="sutil centro">Esta pregunta vuelve mañana.</p>` : ""}
      ${respondida ? `<button class="btn grande" data-act="sig">${alTerminar && i === preguntas.length - 1 ? "Continuar" : "Siguiente"}</button>` : ""}`;
  };
  acciones.op = (el) => {
    if (respondida) return;
    const o = ops[Number(el.dataset.k)];
    o.elegida = true;
    respondida = true;
    const q = preguntas[i];
    acerto = o.ok;
    respuestaQuiz(q.id, o.ok);
    if (o.ok) { ok++; navigator.vibrate?.(20); } else navigator.vibrate?.([60, 40, 60]);
    render();
  };
  acciones.sig = () => { i++; respondida = false; render(); };
  accionVoz();
  render();
}

// ---------------- JEFE ----------------
function vJefe() {
  const n = S.nivel;
  const niv = nivelActual();
  const r = C.requisitosJefe(n);
  h(volver("#/practicar") + `<h2 class="titulo-seccion">${ic("crown", "oro-t")} Jefe del nivel ${n}</h2>
    <section class="card"><b>${esc(niv.nombre)}</b>
    <p class="sutil">Para pasar de nivel tenés que cumplir los requisitos y después ganarle al jefe: responder bien el 80 % de sus preguntas.</p>
    ${r.req.map((x) => `<div class="req ${x.hecho >= x.meta ? "ok" : ""}"><span>${ic(x.hecho >= x.meta ? "check-circle" : "lock-simple")} ${esc(x.txt)}</span><small>${Math.min(x.hecho, x.meta)}/${x.meta}</small></div>`).join("")}
    </section><div id="pelea"></div>`);
  if (n > 6 || !r.preguntas) {
    $("#pelea").innerHTML = `<section class="card centro"><p>El contenido de este nivel está en camino. Mientras tanto, seguí con el repaso y el proyecto.</p></section>`;
    return;
  }
  if (!r.listo) { $("#pelea").innerHTML = `<p class="sutil centro">Todavía no. ¡Seguí practicando!</p>`; return; }
  $("#pelea").innerHTML = `<button class="btn grande brilla" data-act="pelear">${ic("crown")} ¡Desafiar al jefe!</button>`;
  acciones.pelear = () => {
    const preguntas = shuffle(C.QUIZ.filter((q) => q.n === n && C.quizEnsenado(q))).slice(0, 12);
    correrQuiz($("#pelea"), preguntas, (ok, total) => {
      const gano = ok / total >= 0.8;
      if (gano) {
        S.jefes[n] = { fecha: dayStr(), puntaje: ok + "/" + total };
        if (S.nivel < 6) S.nivel++;
        save();
        addXP(100);
        return `<div class="fin-pato chico">${pato("feliz", "salta")}</div><h3>¡Le ganaste al jefe!</h3><p>Desbloqueaste el nivel ${S.nivel}: <b>${esc(nivelActual().nombre)}</b>. Hay frases, conceptos, diálogos y ejercicios nuevos.</p><a class="btn grande" href="#/hoy">Ver el plan</a>`;
      }
      addXP(ok * 2);
      return `<p>Necesitás ${Math.ceil(total * 0.8)}. Repasá lo que fallaste con el quiz y volvé a intentarlo.</p><a class="btn grande" href="#/jefe" data-act="reintentar">Reintentar</a>`;
    });
    acciones.reintentar = () => router();
  };
}

// ---------------- DIÁLOGOS ----------------
function vDialogos() {
  h(volver("#/practicar") + `<h2 class="titulo-seccion">Diálogos</h2>
    <p class="sutil">Primero escuchá <b>sin leer</b>. Después respondé las preguntas y recién ahí mirá el texto.</p>`);
  for (const d of C.DIALOGOS) {
    const ok = C.desbloqueado(d);
    const r = S.dialogos[d.id];
    h(ok
      ? fila(`#/dialogo/${d.id}`, r ? "check" : "chats", r ? "verde" : "oro", esc(d.titulo), esc(d.contexto) + (r ? ` · mejor: ${r.aciertos}/${r.total}` : ""))
      : `<div class="card fila bloqueado"><span class="ico-c gris">${ic("lock-simple")}</span><span class="fila-txt"><b>${esc(d.titulo)}</b><span class="sutil">Nivel ${d.n}</span></span></div>`);
  }
}

function vDialogo(params, id) {
  const d = C.DIALOGOS.find((x) => x.id === id);
  const enSeguir = !!params.seguir;
  if (!d) { location.hash = "#/dialogos"; return; }
  const hablantes = [...new Set(d.lineas.map((l) => l[0]))];
  let respuestas = {}, verTexto = false, sonando = false;
  const preguntas = d.preguntas.map((p) => ({ ...p, opsMez: shuffle(p.ops.map((t, k) => ({ t, ok: k === 0 }))) }));
  accionVoz();

  const render = () => {
    const todas = Object.keys(respuestas).length === preguntas.length;
    view.innerHTML = volverA(params, "#/dialogos") + `<h2 class="titulo-seccion">${esc(d.titulo)}</h2>
      <p class="sutil">${esc(d.contexto)}</p>
      <div class="controles">
        <button class="btn grande" data-act="escuchar">${sonando ? ic("pause") + " Parar" : ic("play") + " Escuchar"}</button>
        <button class="btn secundario" data-act="lento">${ic("timer")} Más lento</button>
      </div>
      <h3>Preguntas</h3>
      ${preguntas.map((p, qi) => `<section class="card"><div class="pregunta">${esc(p.q)} ${botonVoz(p.q)}</div>
        <div class="opciones">${p.opsMez.map((o, k) => {
          const r = respuestas[qi];
          const cls = r != null ? (o.ok ? "ok" : r === k ? "mal" : "") : "";
          return `<button class="opcion ${cls}" data-act="resp" data-q="${qi}" data-k="${k}" ${r != null ? "disabled" : ""}>${esc(o.t)}</button>`;
        }).join("")}</div></section>`).join("")}
      <button class="btn secundario" data-act="texto">${verTexto ? "Ocultar texto" : ic("book-open") + " Mostrar texto y vocabulario"}</button>
      ${verTexto || todas ? `<section class="card guion">${d.lineas.map(([q, t]) => `<p class="linea" data-act="voz" data-lang="en" data-txt="${esc(t)}"><b>${esc(q)}:</b> ${esc(t)}</p>`).join("")}
        <p class="sutil">Tocá una línea para escucharla.</p></section>
        <section class="card"><h3>Vocabulario</h3>${d.vocab.map(([en, es]) => `<div class="vocab"><b>${esc(en)}</b> <span>${esc(es)}</span> ${botonVoz(en)}</div>`).join("")}</section>` : ""}
      ${todas && enSeguir ? botonSeguir : ""}`;
  };

  const escuchar = async (rate) => {
    if (sonando) { sonando = false; tts.parar(); render(); return; }
    player.pausar();
    sonando = true;
    render();
    for (const [quien, txt] of d.lineas) {
      if (!sonando) return;
      const r = await tts.decir(txt, { lang: "en", rate, hablante: hablantes.indexOf(quien) });
      if (r === "stop") break;
      await new Promise((res) => setTimeout(res, 350));
    }
    sonando = false;
    render();
  };
  acciones.escuchar = () => escuchar(1);
  acciones.lento = () => escuchar(0.8);
  acciones.texto = () => { verTexto = !verTexto; render(); };
  acciones.resp = (el) => {
    const qi = Number(el.dataset.q), k = Number(el.dataset.k);
    if (respuestas[qi] != null) return;
    respuestas[qi] = k;
    if (Object.keys(respuestas).length === preguntas.length) {
      const aciertos = preguntas.filter((p, i) => p.opsMez[respuestas[i]].ok).length;
      const prev = S.dialogos[d.id];
      if (!prev || prev.fecha !== dayStr()) addXP(10 + aciertos * 5);
      S.dialogos[d.id] = { fecha: dayStr(), aciertos: Math.max(aciertos, prev?.aciertos || 0), total: preguntas.length };
      save();
      toast(`${aciertos}/${preguntas.length} correctas`);
    }
    render();
  };
  alSalir(() => { sonando = false; tts.parar(); });
  render();
}

// ---------------- SPEAKING ----------------
function vSpeakingLista() {
  h(volver("#/practicar") + `<h2 class="titulo-seccion">Speaking</h2>
    <p class="sutil">Hablá en voz alta (en casa) o murmurando (en el viaje). La app transcribe lo que decís y mide tus <b>palabras por minuto</b>: la mejor medida de fluidez. Un nativo conversando anda entre 120 y 160.</p>`);
  const ult = S.speak.slice(-10).filter((r) => r.wpm);
  if (ult.length) {
    const max = Math.max(160, ...ult.map((r) => r.wpm));
    h(`<section class="card"><b>Tus últimas mediciones (palabras/min)</b><div class="grafico">${ult.map((r) => `<div class="col" title="${r.fecha}"><div style="height:${(100 * r.wpm) / max}%"></div><small>${r.wpm}</small></div>`).join("")}</div></section>`);
  }
  for (const s of C.SPEAKING) {
    const ok = C.desbloqueado(s);
    const intentos = S.speak.filter((r) => r.id === s.id);
    const mejor = Math.max(0, ...intentos.map((r) => r.wpm || 0));
    h(ok
      ? fila(`#/speaking/${s.id}`, intentos.length ? "check" : "microphone", intentos.length ? "verde" : "azul", esc(s.titulo), `${s.seg} s${intentos.length ? ` · ${intentos.length} intento(s)${mejor ? ` · mejor ${mejor} ppm` : ""}` : ""}`)
      : `<div class="card fila bloqueado"><span class="ico-c gris">${ic("lock-simple")}</span><span class="fila-txt"><b>${esc(s.titulo)}</b><span class="sutil">Nivel ${s.n}</span></span></div>`);
  }
}

function vSpeaking(params, id) {
  const s = C.SPEAKING.find((x) => x.id === id);
  if (!s) { location.hash = "#/speaking"; return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let estado = "inicio", rec = null, finales = [], interino = "", t0 = 0, tick = null, resultado = null, verModelo = false;
  let grabador = null, audioUrl = null;
  accionVoz();

  const render = () => {
    const seg = t0 ? Math.round((Date.now() - t0) / 1000) : 0;
    view.innerHTML = volverA(params, "#/speaking") + `<h2 class="titulo-seccion">${esc(s.titulo)}</h2>
      <section class="card"><div class="frente-en">${esc(s.prompt)} ${botonVoz(s.prompt)}</div>
        <p class="sutil">${ic("target")} Objetivo: hablar ~${s.seg} segundos sin cortar.</p>
        <p>${ic("lightbulb")} ${esc(s.tip)}</p>
        <div class="chips-frases">${s.chunks.map((c) => `<span class="chip-frase">${esc(c)}</span>`).join("")}</div>
      </section>
      <section class="card centro" id="grabacion">
        ${estado === "grabando"
          ? `<div class="rec"><span class="punto-rec"></span> ${seg} s</div><p class="transcripcion">${esc(finales.join(" "))} <i>${esc(interino)}</i></p><button class="btn grande mal" data-act="parar">${ic("pause")} Terminar</button>`
          : `<button class="btn grande" data-act="grabar">${ic("microphone")} ${resultado ? "Intentar de nuevo" : "Empezar a hablar"}</button>
             ${SR ? "" : `<p class="sutil">Tu navegador no transcribe voz: vas a poder grabarte y escucharte (sin medir palabras por minuto).</p>`}`}
        ${resultado ? `<div class="resultado-speak">
            ${resultado.wpm ? `<div class="stats"><div><span class="big">${resultado.wpm}</span><small>palabras/min</small></div><div><span class="big">${resultado.palabras}</span><small>palabras</small></div><div><span class="big">${resultado.seg} s</span><small>duración</small></div></div>
              <p class="sutil">${resultado.wpm >= 120 ? "¡Ritmo nativo!" : resultado.wpm >= 90 ? "Buen ritmo, seguí así." : "Todavía lento: usá más frases hechas y no busques la palabra perfecta."}</p>
              <p class="transcripcion"><b>Lo que entendió el celular:</b> ${esc(resultado.texto || "(nada)")}</p>
              <p class="sutil">Si entendió mal algo, puede ser la pronunciación... o el ruido.</p>` : ""}
            ${audioUrl ? `<audio controls src="${audioUrl}"></audio>` : ""}
          </div>` : ""}
      </section>
      <button class="btn secundario" data-act="modelo">${verModelo ? "Ocultar respuesta modelo" : ic("eye") + " Ver respuesta modelo"}</button>
      ${verModelo ? `<section class="card"><p>${esc(s.modelo)}</p>${botonVoz(s.modelo, "en", "Escuchar (para repetir atrás: shadowing)")}</section>` : ""}
      ${resultado && params.seguir ? botonSeguir : ""}`;
  };

  const terminar = (texto, segs) => {
    const palabras = wordCount(texto);
    const wpm = SR && segs > 3 ? Math.round(palabras / (segs / 60)) : 0;
    resultado = { texto, palabras, seg: segs, wpm };
    const primeraVezHoy = !S.speak.some((r) => r.id === s.id && r.fecha === dayStr());
    S.speak.push({ id: s.id, fecha: dayStr(), wpm, palabras, seg: segs });
    if (S.speak.length > 300) S.speak.splice(0, S.speak.length - 300);
    save();
    addXP(primeraVezHoy ? 15 : 5);
    estado = "listo";
    render();
  };

  acciones.grabar = async () => {
    player.pausar();
    tts.parar();
    finales = []; interino = ""; resultado = null; audioUrl = null;
    if (SR) {
      rec = new SR();
      rec.lang = "en-US";
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (ev) => {
        interino = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) finales.push(ev.results[i][0].transcript.trim());
          else interino += ev.results[i][0].transcript;
        }
        const p = $(".transcripcion");
        if (p) p.innerHTML = esc(finales.join(" ")) + " <i>" + esc(interino) + "</i>";
      };
      rec.onerror = (e) => {
        if (e.error === "not-allowed") { toast("Necesito permiso para usar el micrófono."); estado = "inicio"; render(); }
        else if (e.error === "network") toast("La transcripción necesita internet. Probá con señal o en casa.");
      };
      rec.onend = () => { if (estado === "grabando") { try { rec.start(); } catch (e) { /* ya arrancó */ } } };
      try { rec.start(); } catch (e) { toast("No se pudo iniciar el micrófono."); return; }
    } else if (navigator.mediaDevices?.getUserMedia && window.MediaRecorder) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const partes = [];
        grabador = new MediaRecorder(stream);
        grabador.ondataavailable = (e) => partes.push(e.data);
        grabador.onstop = () => { stream.getTracks().forEach((t) => t.stop()); audioUrl = URL.createObjectURL(new Blob(partes)); render(); };
        grabador.start();
      } catch (e) { toast("No hay acceso al micrófono."); return; }
    }
    estado = "grabando";
    t0 = Date.now();
    tick = setInterval(() => { const r = $(".rec"); if (r) r.innerHTML = '<span class="punto-rec"></span> ' + Math.round((Date.now() - t0) / 1000) + " s"; }, 500);
    render();
  };
  acciones.parar = () => {
    const segs = Math.round((Date.now() - t0) / 1000);
    estado = "procesando";
    clearInterval(tick);
    if (rec) { rec.onend = null; try { rec.stop(); } catch (e) { /* nada */ } }
    if (grabador && grabador.state !== "inactive") grabador.stop();
    // Damos un momento para que llegue el último resultado final.
    setTimeout(() => terminar((finales.join(" ") + " " + interino).trim(), segs), 700);
  };
  acciones.modelo = () => { verModelo = !verModelo; render(); };
  alSalir(() => { clearInterval(tick); if (rec) { rec.onend = null; try { rec.abort(); } catch (e) { /* nada */ } } if (grabador && grabador.state !== "inactive") grabador.stop(); });
  render();
}

// ---------------- SQL ----------------
let sqlMotor = null;
async function motorSQL() {
  if (!sqlMotor) {
    sqlMotor = await import("./sqllab.js");
    await sqlMotor.iniciar();
  }
  return sqlMotor;
}

function esquemaHTML() {
  return `<details class="esquema"><summary>${ic("database")} Ver tablas</summary>${TABLAS.map((t) => `<p><b>${t.t}</b>(${esc(t.cols)})<br><span class="sutil">${esc(t.desc)}</span></p>`).join("")}
    <p class="sutil">Motor: SQLite. Fecha de hace N días: <code>datetime('now', '-N days')</code>. Fecha sin hora: <code>date(columna)</code>.</p></details>`;
}

function vSqlLista() {
  const total = C.EJERCICIOS.length, hechos = C.EJERCICIOS.filter((e) => C.sqlEstado(e.id) === "limpio").length;
  const aRepasar = C.EJERCICIOS.filter((e) => C.sqlEstado(e.id) === "repasar").length;
  h(`<h2 class="titulo-seccion">Laboratorio SQL</h2>
    <p class="sutil">Una base real (SQLite) dentro del celular, con cámaras, infracciones y reviews. Funciona sin internet. Ideal para tu hora en casa.</p>
    ${barra(hechos, total)}<p class="sutil">${hechos}/${total} resueltos sin ayuda${aRepasar ? ` · ${aRepasar} para repetir otro día` : ""}</p>
    ${fila("#/sql/sandbox", "terminal-window", "verde", "Sandbox", "Escribí cualquier consulta y mirá qué devuelve")}
    ${esquemaHTML()}`);
  for (const niv of [1, 2]) {
    h(`<h3>Nivel ${niv}</h3>`);
    for (const e of C.EJERCICIOS.filter((x) => x.n === niv)) {
      const ok = C.desbloqueado(e);
      const est = C.sqlEstado(e.id);
      const repHoy = est === "repasar" && S.sql[e.id].fecha === dayStr();
      const sub = est === "repasar" ? (repHoy ? "Resuelto con ayuda · repetilo otro día sin ayuda" : "Ya podés repetirlo: sin pista ni solución") : e.enunciado.split("\n")[0].slice(0, 90);
      h(ok
        ? fila(`#/sql/${e.id}`, est === "limpio" ? "check" : est === "repasar" ? "arrows-clockwise" : "database", est === "limpio" ? "verde" : est === "repasar" ? "oro" : "azul", esc(e.titulo), esc(sub))
        : `<div class="card fila bloqueado"><span class="ico-c gris">${ic("lock-simple")}</span><span class="fila-txt"><b>${esc(e.titulo)}</b></span></div>`);
    }
  }
}

const BORRADORES = "aip-sql-borradores";
const leerBorradores = () => { try { return JSON.parse(localStorage.getItem(BORRADORES)) || {}; } catch (e) { return {}; } };
const guardarBorrador = (id, txt) => { const b = leerBorradores(); b[id] = txt; localStorage.setItem(BORRADORES, JSON.stringify(b)); };

const TECLAS = ["SELECT", "FROM", "WHERE", "JOIN", "LEFT JOIN", "ON", "GROUP BY", "HAVING", "ORDER BY", "DESC", "LIMIT", "COUNT(*)", "AS", "AND", "IS NULL", "IN", "=", "'", ",", "(", ")", "*", ";"];

function editorHTML(id, valor) {
  return `<div class="teclas">${TECLAS.map((t) => `<button data-act="tecla" data-t="${esc(t)}">${esc(t)}</button>`).join("")}</div>
    <textarea id="${id}" class="editor" rows="6" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" placeholder="SELECT ...">${esc(valor || "")}</textarea>`;
}
function accionTeclas(idEditor) {
  acciones.tecla = (el) => {
    const ta = $("#" + idEditor);
    let t = el.dataset.t;
    const antes = ta.value.slice(0, ta.selectionStart), despues = ta.value.slice(ta.selectionEnd);
    if (/^[A-Z]/.test(t) && antes && !/\s$/.test(antes)) t = " " + t;
    if (/^[A-Z]/.test(t)) t += " ";
    ta.value = antes + t + despues;
    const pos = (antes + t).length;
    ta.focus();
    ta.setSelectionRange(pos, pos);
    ta.dispatchEvent(new Event("input"));
  };
}

function tablaHTML(r, max = 50) {
  if (!r) return `<p class="sutil">(sin resultados)</p>`;
  const filas = r.values.slice(0, max);
  return `<div class="tabla-wrap"><table><thead><tr>${r.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
    <tbody>${filas.map((f) => `<tr>${f.map((v) => `<td>${v === null ? '<i class="sutil">NULL</i>' : esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <p class="sutil">${r.values.length} fila(s)${r.values.length > max ? ` · mostrando ${max}` : ""}</p>`;
}

function vSql(params, id) {
  const e = C.EJERCICIOS.find((x) => x.id === id);
  if (!e) { location.hash = "#/sql"; return; }
  let intentos = 0;
  const hoy = dayStr();
  const repite = C.sqlEstado(e.id) === "repasar" && S.sql[e.id].fecha !== hoy;
  if (repite) guardarBorrador(e.id, "");
  // Si ya lo resolviste, el editor arranca vacío (para practicar de memoria); tu última respuesta queda a un toque.
  const resuelto = !!S.sql[e.id]?.ok;
  const anterior = leerBorradores()[e.id] || "";
  const hoyConAyuda = C.sqlEstado(e.id) === "repasar" && S.sql[e.id].fecha === hoy;
  const limpio = () => C.sqlEstado(e.id) === "limpio";
  const ayuda = () => ayudaHTML(C.ayudaSql(e.id));
  h(volverA(params, "#/sql") + `<h2 class="titulo-seccion">${esc(e.titulo)}</h2>
    <section class="card"><p>${fmt(e.enunciado)}</p>${esquemaHTML()}</section>
    ${repite ? `<section class="card aviso">${ic("arrows-clockwise")} <b>Repaso:</b> lo resolviste con ayuda otro día. Hacelo de nuevo de memoria, sin pista ni solución, para que cuente para el jefe.</section>` : ""}
    ${hoyConAyuda ? `<section class="card aviso">${ic("clock")} Hoy lo resolviste con ayuda. Desde mañana te va a tocar hacerlo de memoria para que cuente para el jefe. Si querés, practicalo igual.</section>` : ""}
    ${editorHTML("ed", resuelto ? "" : anterior)}
    ${resuelto && anterior.trim() ? `<button class="btn-link" data-act="anterior">${ic("arrow-counter-clockwise")} Ver mi última respuesta</button>` : ""}
    <div class="botonera">
      <button class="btn grande" data-act="correr">${ic("play")} Ejecutar y corregir</button>
    </div>
    <div class="botonera">
      <button class="btn secundario" data-act="pista">${ic("lightbulb")} Pista</button>
      <button class="btn secundario" data-act="solucion">${ic("eye")} Solución</button>
    </div>
    ${limpio() ? "" : `<p class="sutil">Si usás la pista o la solución, el ejercicio cuenta hoy, pero vas a tener que repetirlo otro día sin ayuda para que valga para el jefe.</p>`}
    <div id="salida"></div>`);
  accionTeclas("ed");
  const ed = $("#ed");
  ed.addEventListener("input", () => guardarBorrador(e.id, ed.value));
  acciones.anterior = (el) => { ed.value = anterior; el.remove(); };
  const salida = $("#salida");

  acciones.correr = async () => {
    const sql = ed.value.trim();
    if (!sql) { toast("Escribí una consulta primero"); return; }
    salida.innerHTML = `<p class="sutil">Ejecutando...</p>`;
    let M;
    try { M = await motorSQL(); } catch (err) { salida.innerHTML = `<p class="incorrecto">No se pudo cargar el motor SQL: ${esc(err.message)}</p>`; return; }
    intentos++;
    const r = M.corregir(e, sql);
    if (!r.u.ok) {
      salida.innerHTML = `<section class="card error"><b>${ic("x-circle")} Error</b><pre>${esc(r.motivo)}</pre></section>${ayuda()}`;
      return;
    }
    const mostrado = e.tipo === "check" ? (r.u.resultado || r.u.check) : r.u.resultado;
    if (r.correcto) {
      const antes = S.sql[e.id] || {};
      const estAntes = C.sqlEstado(e.id);
      const ayudaHoy = antes.ayuda === hoy ? antes.ayudaTipo : null; // la ayuda de otro día no cuenta: ya pasó tiempo
      if (estAntes === "limpio") {
        // ya estaba resuelto sin ayuda: no cambia nada
      } else if (ayudaHoy) {
        if (!estAntes) addXP(ayudaHoy === "solucion" ? 5 : 15);
        S.sql[e.id] = { ...antes, ok: true, repasar: true, fecha: hoy };
      } else {
        addXP(estAntes === "repasar" ? 15 : intentos === 1 ? 25 : 20);
        S.sql[e.id] = { ok: true, repasar: false, fecha: hoy };
      }
      save();
      navigator.vibrate?.(30);
    }
    const sig = C.EJERCICIOS[C.EJERCICIOS.indexOf(e) + 1];
    salida.innerHTML = `<section class="card ${r.correcto ? "exito" : "error"}">
      <b>${r.correcto ? ic("check-circle") + " ¡Correcto!" : ic("x-circle") + " Todavía no"}</b>
      ${r.correcto ? "" : `<p>${esc(r.motivo || "")}</p>`}
      ${r.correcto && C.sqlEstado(e.id) === "repasar" ? `<p>${ic("arrows-clockwise")} Cuenta como resuelto con ayuda. Repetilo otro día, sin pista ni solución, para que valga para el jefe.</p>` : ""}
      ${e.tipo === "check" && r.u.cambios ? `<p class="sutil">Filas modificadas: ${r.u.cambios}</p>` : ""}
      ${tablaHTML(mostrado)}
      <p class="sutil">${ic("timer")} ${r.u.ms.toFixed(1)} ms</p>
      ${r.correcto && params.seguir ? botonSeguir : r.correcto && sig && C.desbloqueado(sig) ? `<a class="btn grande" href="#/sql/${sig.id}">Siguiente ejercicio →</a>` : ""}
    </section>${r.correcto ? "" : ayuda()}`;
  };
  const marcarAyuda = (tipo) => {
    if (limpio()) return;
    const st = S.sql[e.id] || {};
    S.sql[e.id] = { ...st, ayuda: hoy, ayudaTipo: st.ayuda === hoy && st.ayudaTipo === "solucion" ? "solucion" : tipo };
    save();
  };
  acciones.pista = () => { marcarAyuda("pista"); salida.innerHTML = `<section class="card"><b>${ic("lightbulb")} Pista</b><p>${fmt(e.pista)}</p></section>${ayuda()}`; };
  acciones.solucion = () => {
    if (!limpio() && intentos < 2 && !confirm("¿Seguro? Intentalo al menos dos veces antes: equivocarse es donde se aprende.")) return;
    marcarAyuda("solucion");
    salida.innerHTML = `<section class="card"><b>${ic("eye")} Solución</b><pre><code>${esc(e.solucion)}</code></pre>
      <button class="btn secundario" data-act="copiar">Copiar al editor</button>
      <p class="sutil">Leela, entendé cada parte, borrala y escribila de memoria.</p></section>${ayuda()}`;
  };
  acciones.copiar = () => { ed.value = e.solucion; guardarBorrador(e.id, ed.value); };
  motorSQL().catch(() => {}); // precargar
}

function vSandbox() {
  h(volver("#/sql") + `<h2 class="titulo-seccion">Sandbox SQL</h2>
    <p class="sutil">Cada ejecución arranca de la base original: podés hacer DELETE o DROP sin miedo.</p>
    ${esquemaHTML()}${editorHTML("sb", leerBorradores().sandbox || "SELECT * FROM infractions LIMIT 10;")}
    <button class="btn grande" data-act="correr">▶️ Ejecutar</button><div id="salida"></div>`);
  accionTeclas("sb");
  const ed = $("#sb");
  ed.addEventListener("input", () => guardarBorrador("sandbox", ed.value));
  acciones.correr = async () => {
    const M = await motorSQL();
    const r = M.ejecutar(ed.value);
    $("#salida").innerHTML = r.ok
      ? (r.todos.length ? r.todos.map((x) => tablaHTML(x)).join("") : `<p class="sutil">OK · filas modificadas: ${r.cambios}</p>`) + `<p class="sutil">${ic("timer")} ${r.ms.toFixed(1)} ms</p>`
      : `<section class="card error"><pre>${esc(r.error)}</pre></section>`;
  };
}

// ---------------- MÁS ----------------
function vMas() {
  h(`<h2 class="titulo-seccion">Más</h2>
    ${fila("#/mas/progreso", "chart-line-up", "verde", "Progreso", "XP, racha, puntos flojos, velocidad al hablar")}
    ${fila("#/mas/mapa", "map-trifold", "azul", "Mapa de 6 meses", "Niveles, temas y jefes")}
    ${fila("#/mas/rutina", "calendar-check", "morado", "Rutina sugerida", "Qué hacer en el viaje y en casa")}
    ${fila("#/mas/proyecto", "wrench", "oro", "Proyecto de fin de semana", `${esc(PROYECTO.nombre)}: tu portfolio, semana a semana`)}
    ${fila("#/mas/recursos", "microphone-stage", "rosa", "Podcasts recomendados", "Para el resto del viaje")}
    ${fila("#/mas/ajustes", "gear", "gris", "Ajustes", "Voz, sonidos, meta diaria, backup")}
    ${deferredInstall ? `<button class="btn grande secundario" data-act="instalar">${ic("download-simple")} Instalar la app</button>` : ""}`);
  acciones.instalar = async () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; router(); } };
}

function vMapa() {
  h(volver("#/mas") + `<h2 class="titulo-seccion">Mapa</h2>`);
  for (const n of C.NIVELES) {
    const estado = n.n < S.nivel ? "superado" : n.n === S.nivel ? "actual" : "bloqueado";
    const icon = estado === "superado" ? "check" : estado === "actual" ? "target" : "lock-simple";
    h(`<section class="card nivel ${estado}"><div class="nivel-head"><span class="ico-c ${estado === "superado" ? "verde" : estado === "actual" ? "morado" : "gris"}">${ic(icon)}</span><span><small>Nivel ${n.n} · ${esc(n.semanas)}</small><br><b>${esc(n.nombre)}</b></span></div>
      <p><b>Inglés:</b> ${esc(n.en)}</p><p><b>Técnico:</b> ${esc(n.tech)}</p>
      ${S.jefes[n.n] ? `<p class="sutil">${ic("crown")} Jefe vencido el ${S.jefes[n.n].fecha} (${S.jefes[n.n].puntaje})</p>` : ""}
      ${estado === "actual" ? `<a class="btn secundario" href="#/jefe">Ver requisitos del jefe</a>` : ""}
    </section>`);
  }
  h(`<p class="sutil">Los niveles 5 y 6 tienen menos contenido por ahora: se va sumando a medida que avances.</p>`);
}

function vProyecto() {
  const totalT = PROYECTO.semanas.reduce((a, s) => a + s.tareas.length, 0);
  const hechas = PROYECTO.semanas.reduce((a, s) => a + s.tareas.filter((_, i) => S.proyecto[s.id]?.[i]).length, 0);
  h(volver("#/mas") + `<h2 class="titulo-seccion">${esc(PROYECTO.nombre)}</h2>
    <section class="card"><p>${esc(PROYECTO.idea)}</p><p class="sutil">Una semana = una entrega. Todo en inglés: código, commits y README. Cada tarea te da una historia para la entrevista.</p>
    ${barra(hechas, totalT)}<p class="sutil">${hechas}/${totalT} tareas</p></section>`);
  const actual = PROYECTO.semanas.find((s) => s.tareas.some((_, i) => !S.proyecto[s.id]?.[i]));
  PROYECTO.semanas.forEach((s, k) => {
    const n = s.tareas.filter((_, i) => S.proyecto[s.id]?.[i]).length;
    h(`<details class="card semana" ${s === actual ? "open" : ""}><summary><b>Semana ${k + 1}: ${esc(s.titulo)}</b> <small>${n}/${s.tareas.length}</small></summary>
      ${s.tareas.map((t, i) => `<label class="tarea"><input type="checkbox" data-s="${s.id}" data-i="${i}" ${S.proyecto[s.id]?.[i] ? "checked" : ""}> ${esc(t)}</label>`).join("")}
      <p class="sutil">${ic("graduation-cap")} Aprendés: ${esc(s.aprendes)}</p>
      <p class="frase-entrevista">${ic("microphone-stage")} «${esc(s.frase)}» ${botonVoz(s.frase)}</p>
    </details>`);
  });
  accionVoz();
  const alCambiarTarea = (ev) => {
    const cb = ev.target.closest("input[type=checkbox][data-s]");
    if (!cb) return;
    const sid = cb.dataset.s, i = cb.dataset.i;
    S.proyecto[sid] = S.proyecto[sid] || {};
    S.proyecto[sid][i] = cb.checked;
    if (cb.checked && !S.proyecto[sid]["x" + i]) { S.proyecto[sid]["x" + i] = true; addXP(15); }
    save();
  };
  view.addEventListener("change", alCambiarTarea);
  alSalir(() => view.removeEventListener("change", alCambiarTarea));
}

function vProgreso() {
  const dias = [...Array(14)].map((_, k) => dayStr(addDays(new Date(), k - 13)));
  const max = Math.max(50, ...dias.map((d) => S.xpDia[d] || 0));
  const todas = [...C.FRASES, ...C.ERRORES, ...C.CONCEPTOS];
  const aprendidas = todas.filter((x) => aprendida(x.id)).length;
  const sqlOk = C.EJERCICIOS.filter((e) => C.sqlEstado(e.id) === "limpio").length;
  const conWpm = S.speak.filter((r) => r.wpm);
  const prom = (arr) => (arr.length ? Math.round(arr.reduce((a, r) => a + r.wpm, 0) / arr.length) : 0);
  accionVoz();
  h(volver("#/mas") + `<h2 class="titulo-seccion">Progreso</h2>
    <section class="stats">
      <div class="naranja">${ic("fire")}<span class="big">${rachaActual()}</span><small>racha</small></div>
      <div class="oro">${ic("lightning")}<span class="big">${S.xp}</span><small>XP total</small></div>
      <div class="azul">${ic("headphones")}<span class="big">${Math.round((S.audioSeg || 0) / 60)}</span><small>min de audio</small></div>
    </section>
    <section class="card"><b>XP de los últimos 14 días</b>
      <div class="grafico">${dias.map((d) => `<div class="col"><div style="height:${(100 * (S.xpDia[d] || 0)) / max}%"></div><small>${d.slice(8)}</small></div>`).join("")}</div>
    </section>
    <section class="card">
      <div class="req"><span>${ic("cards")} Tarjetas aprendidas</span><small>${aprendidas}/${todas.length}</small></div>${barra(aprendidas, todas.length)}
      <div class="req"><span>${ic("database")} Ejercicios SQL</span><small>${sqlOk}/${C.EJERCICIOS.length}</small></div>${barra(sqlOk, C.EJERCICIOS.length)}
      <div class="req"><span>${ic("chats")} Diálogos completados</span><small>${Object.keys(S.dialogos).length}/${C.DIALOGOS.length}</small></div>${barra(Object.keys(S.dialogos).length, C.DIALOGOS.length)}
      <div class="req"><span>${ic("microphone")} Prácticas de speaking</span><small>${S.speak.length}</small></div>
    </section>
    ${(() => { const f = C.puntosFlojos(); return f.length ? `<section class="card"><b>${ic("target")} Tus puntos flojos</b><p class="sutil">Tocá uno para ver la explicación. Salen de la lista cuando los resolvés sin ayuda.</p>${flojosHTML(f)}</section>` : ""; })()}
    <section class="card"><b>${ic("microphone")} Velocidad al hablar</b>
      ${conWpm.length ? `<p>Primeras 3: <b>${prom(conWpm.slice(0, 3))}</b> ppm → últimas 3: <b>${prom(conWpm.slice(-3))}</b> ppm</p><p class="sutil">Meta: 110–130 palabras por minuto con frases naturales.</p>` : `<p class="sutil">Todavía no hay mediciones. Probá un ejercicio de speaking.</p>`}
    </section>`);
}

function vRutina() {
  const dia = new Date().getDay();
  const grupos = [["Lunes a viernes", RUTINA.semana], ["Sábado", RUTINA.sabado], ["Domingo", RUTINA.domingo]];
  h(volver("#/mas") + `<h2 class="titulo-seccion">Rutina sugerida</h2>
    <p class="sutil">Una guía, no una obligación: lo importante es seguir el camino todos los días.</p>`);
  for (const [nombre, bloques] of grupos) {
    const hoy = (nombre === "Sábado" && dia === 6) || (nombre === "Domingo" && dia === 0) || (nombre === "Lunes a viernes" && dia > 0 && dia < 6);
    h(`<details class="card" ${hoy ? "open" : ""}><summary><b>${nombre}</b>${hoy ? ' <span class="pill">hoy</span>' : ""}</summary>
      ${bloques.map((b) => `<div class="bloque"><h3>${esc(b.titulo)}</h3><p class="sutil">${esc(b.nota)}</p>
        ${b.items.map((it) => `<a class="item-plan" href="${it.href}">${esc(it.txt)} <small>· ${it.min} min</small></a>`).join("")}</div>`).join("")}
    </details>`);
  }
}

function vRecursos() {
  h(volver("#/mas") + `<h2 class="titulo-seccion">Para el resto del viaje</h2>
    <p class="sutil">La app cubre ~1 h por viaje. El resto, podcasts reales: buscalos en Spotify o en tu app de podcasts y bajalos con Wi-Fi.</p>
    ${RECURSOS.map((r) => `<section class="card"><b>${esc(r.nombre)}</b><br><small>${esc(r.tipo)} · ${esc(r.nivel)}</small><p>${esc(r.por)}</p></section>`).join("")}
    <section class="card"><b>Consejos</b><ul>${CONSEJOS_LISTENING.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></section>`);
}

function vAjustes() {
  const enV = tts.vocesDe("en"), esV = tts.vocesDe("es");
  const opc = (lista, sel) => `<option value="">Automática</option>` + lista.map((v) => `<option value="${esc(v.name)}" ${v.name === sel ? "selected" : ""}>${esc(v.name)} (${esc(v.lang)})</option>`).join("");
  h(volver("#/mas") + `<h2 class="titulo-seccion">Ajustes</h2>
    <section class="card form">
      <label>Voz en inglés<select id="vEn">${opc(enV, S.cfg.voiceEn)}</select></label>
      <button class="btn secundario" data-act="probarEn">${ic("speaker-high")} Probar</button>
      <label>Voz en español<select id="vEs">${opc(esV, S.cfg.voiceEs)}</select></label>
      <button class="btn secundario" data-act="probarEs">${ic("speaker-high")} Probar</button>
      ${enV.length ? "" : `<p class="sutil">No se encontraron voces en inglés. Instalá «English (United States)» en el motor de texto a voz de Google (Ajustes de Android).</p>`}
      <label>Velocidad del inglés: <b id="lRate">${S.cfg.rate}×</b><input type="range" id="rate" min="0.6" max="1.4" step="0.05" value="${S.cfg.rate}"></label>
      <label>Pausas para pensar y repetir: <b id="lPausa">${S.cfg.pausa}×</b><input type="range" id="pausa" min="0.6" max="1.8" step="0.1" value="${S.cfg.pausa}"></label>
      <label>Tarjetas nuevas por día: <b id="lNuevos">${S.cfg.nuevosPorDia}</b><input type="range" id="nuevos" min="3" max="30" step="1" value="${S.cfg.nuevosPorDia}"></label>
      <label class="switch"><input type="checkbox" id="esPrimero" ${S.cfg.esPrimero ? "checked" : ""}> Conceptos de audio: primero en español</label>
      <label class="switch"><input type="checkbox" id="mediaSession" ${S.cfg.mediaSession ? "checked" : ""}> Controles con botones de auriculares (experimental)</label>
      <label class="switch"><input type="checkbox" id="sonidos" ${S.cfg.sonidos !== false ? "checked" : ""}> Sonidos en las lecciones</label>
      <label>Meta diaria<select id="metaXP">${[[20, "Tranqui · 20 XP"], [30, "Normal · 30 XP"], [50, "Seria · 50 XP"], [80, "Intensa · 80 XP"]].map(([v, t]) => `<option value="${v}" ${(S.cfg.metaXP || 30) === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    </section>
    <section class="card form">
      <label>Nivel actual (manual)<select id="nivel">${C.NIVELES.map((n) => `<option value="${n.n}" ${n.n === S.nivel ? "selected" : ""}>${n.n}. ${esc(n.nombre)}</option>`).join("")}</select></label>
      <p class="sutil">Lo normal es subir de nivel ganándole al jefe. Usalo solo si ya dominás un nivel.</p>
    </section>
    <section class="card form">
      <b>Backup del progreso</b>
      <p class="sutil">Todo se guarda solo en este celular. Si borrás los datos de Chrome, se pierde.</p>
      <button class="btn secundario" data-act="exportar">${ic("download-simple")} Descargar backup</button>
      <label class="btn secundario">${ic("upload-simple")} Restaurar backup<input type="file" id="importar" accept="application/json,.json" hidden></label>
      <button class="btn mal" data-act="reset">${ic("trash")} Borrar todo el progreso</button>
    </section>
    <p class="sutil centro">Versión ${VERSION}</p>`);

  const bind = (id, fn) => $("#" + id).addEventListener("input", fn);
  $("#vEn").addEventListener("change", (e) => { S.cfg.voiceEn = e.target.value; save(); });
  $("#vEs").addEventListener("change", (e) => { S.cfg.voiceEs = e.target.value; save(); });
  bind("rate", (e) => { S.cfg.rate = Number(e.target.value); $("#lRate").textContent = S.cfg.rate + "×"; save(); });
  bind("pausa", (e) => { S.cfg.pausa = Number(e.target.value); $("#lPausa").textContent = S.cfg.pausa + "×"; save(); });
  bind("nuevos", (e) => { S.cfg.nuevosPorDia = Number(e.target.value); $("#lNuevos").textContent = S.cfg.nuevosPorDia; save(); });
  $("#esPrimero").addEventListener("change", (e) => { S.cfg.esPrimero = e.target.checked; save(); });
  $("#mediaSession").addEventListener("change", (e) => { S.cfg.mediaSession = e.target.checked; save(); });
  $("#sonidos").addEventListener("change", (e) => { S.cfg.sonidos = e.target.checked; save(); if (e.target.checked) sonido.ok(); });
  $("#metaXP").addEventListener("change", (e) => { S.cfg.metaXP = Number(e.target.value); save(); actualizarChips(); });
  $("#nivel").addEventListener("change", (e) => { S.nivel = Number(e.target.value); save(); toast("Nivel cambiado"); });
  $("#importar").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { importar(await f.text()); toast("Backup restaurado"); router(); } catch (err) { toast(err.message, 3500); }
  });
  acciones.probarEn = () => tts.decir("Quick heads-up: the deploy got pushed back to Thursday.", { lang: "en" });
  acciones.probarEs = () => tts.decir("Aviso rápido: el deploy se postergó al jueves.", { lang: "es" });
  acciones.exportar = () => {
    const blob = new Blob([exportar()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `backup-ingles-backend-${dayStr()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  acciones.reset = () => {
    if (!confirm("¿Borrar TODO el progreso? No se puede deshacer.")) return;
    if (!confirm("¿Seguro seguro? Te conviene descargar un backup antes.")) return;
    reiniciar();
    toast("Progreso borrado");
    location.hash = "#/hoy";
  };
}

// ---------------- PWA ----------------
const VERSION = "2.0.2";
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; });

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").then((reg) => {
    // Buscar versión nueva cada vez que la app vuelve a primer plano (una PWA casi nunca «recarga»).
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
  }).catch((e) => console.warn("SW", e));
  let recargando = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (recargando) return;
    if (player.P.sonando) { toast("Hay una versión nueva: pausá y se actualiza.", 4000); const esperar = setInterval(() => { if (!player.P.sonando) { clearInterval(esperar); location.reload(); } }, 2000); return; }
    recargando = true;
    location.reload();
  });
}

window.addEventListener("hashchange", router);
router();
