import { $, $$, esc, fmt, shuffle, dayStr, addDays, toast, wordCount } from "./util.js";
import { S, save, addXP, rachaActual, xpHoy, calificar, vista, contarNuevo, bloqueHecho, toggleBloque, exportar, importar, reiniciar, aprendida, reforzar, respuestaQuiz, diario } from "./store.js";
import * as tts from "./tts.js";
import * as player from "./player.js";
import * as C from "./content.js";
import { RUTINA, PROYECTO, RECURSOS, CONSEJOS_LISTENING } from "./data/plan.js";
import { TABLAS } from "./data/sql.js";

const view = $("#view");
let limpiezas = [];
let acciones = {};
const alSalir = (fn) => limpiezas.push(fn);

// ---------------- Router ----------------
const RUTAS = [
  [/^\/?$|^\/hoy$/, vHoy, "hoy"],
  [/^\/seguir$/, vSeguir, "hoy"],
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

function actualizarChips() {
  $("#chip-racha").textContent = "🔥 " + rachaActual();
  $("#chip-xp").textContent = "⭐ " + xpHoy();
}
window.addEventListener("xp", (e) => {
  actualizarChips();
  const b = document.createElement("div");
  b.className = "xp-flotante";
  b.textContent = "+" + e.detail + " XP";
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 1300);
});

const h = (html) => { view.insertAdjacentHTML("beforeend", html); };
const volver = (href, txt = "Volver") => `<a class="volver" href="${href}">← ${txt}</a>`;
const barra = (v, max) => `<div class="barra"><div style="width:${max ? Math.min(100, (100 * v) / max) : 0}%"></div></div>`;
const nivelActual = () => C.NIVELES.find((n) => n.n === S.nivel) || C.NIVELES[C.NIVELES.length - 1];

function botonVoz(texto, lang = "en", etiqueta = "🔊") {
  return `<button class="btn-voz" data-act="voz" data-lang="${lang}" data-txt="${esc(texto)}" aria-label="Escuchar">${etiqueta}</button>`;
}
function accionVoz() {
  acciones.voz = (el) => { player.pausar(); tts.decir(el.dataset.txt, { lang: el.dataset.lang }); };
}

// ---------------- AYUDA EN EL MOMENTO ----------------
// Muestra la explicación de una tarjeta (concepto, frase o error típico) ahí mismo.
function explicacionHTML(id) {
  const t = C.tarjeta(id);
  if (!t) return "";
  const x = t.x;
  if (t.mazo === "frases") return `<div class="explica"><b>${esc(x.en)}</b> ${botonVoz(x.en)}<p>🇦🇷 ${esc(x.es)}</p><p class="sutil">${esc(x.ex)}<br>${esc(x.exEs)}</p></div>`;
  if (t.mazo === "errores") return `<div class="explica"><p class="correcto">✅ ${esc(x.bien)} ${botonVoz(x.bien.split(" / ")[0])}</p><p class="incorrecto">❌ ${esc(x.mal)}</p><p>${esc(x.por)}</p></div>`;
  return `<div class="explica"><b>${esc(x.q)}</b><div class="respuesta">${fmt(x.a)}</div></div>`;
}
// Bloque «Para entenderlo»: muestra la explicación y agenda la tarjeta para mañana.
function ayudaHTML(ids, titulo = "📖 Para entenderlo") {
  if (!ids.length) return "";
  ids.forEach(reforzar);
  return `<section class="card ayuda"><b>${titulo}</b>${ids.map(explicacionHTML).join("")}
    <p class="sutil">Esta explicación vuelve mañana en tus tarjetas para que se te fije.</p></section>`;
}
const volverA = (params, def) => (params.seguir ? volver("#/seguir", "Seguir") : volver(def));
const botonSeguir = `<a class="btn grande" href="#/seguir">▶️ Seguir</a>`;

// ---------------- HOY ----------------
function vHoy() {
  const dia = new Date().getDay();
  const bloques = dia === 6 ? RUTINA.sabado : dia === 0 ? RUTINA.domingo : RUTINA.semana;
  const niv = nivelActual();
  const nombresDia = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

  if (!S.bienvenidaCerrada) {
    h(`<section class="card bienvenida">
      <h2>¡Bienvenido! 👋</h2>
      <p>Esta app está armada a partir de tu diagnóstico. Cada día te propone qué hacer en el <b>viaje de ida</b>, el <b>de vuelta</b> y <b>en casa</b>.</p>
      <ol>
        <li><b>Instalala:</b> menú de Chrome (⋮) → <i>Agregar a la pantalla principal</i>.</li>
        <li><b>Voz sin internet:</b> Ajustes de Android → Sistema → Idiomas → Salida de texto a voz → Google → Instalar datos de voz → <i>English (United States)</i>. El camino puede variar según el celular.</li>
        <li>En el viaje usá <b>🎧 Audio</b> con auriculares. La pantalla tiene que quedar encendida: usá el modo <b>🌑 pantalla negra</b> para ahorrar batería.</li>
      </ol>
      <p class="sutil">Tu progreso se guarda en este celular. Hacé un backup de vez en cuando (Más → Ajustes).</p>
      <button class="btn grande secundario" data-act="cerrarBienvenida">Entendido, no mostrar más</button>
    </section>`);
  }

  const r = C.resumenHoy();
  const partes = [
    r.tarjetas && `${r.tarjetas} tarjeta${r.tarjetas > 1 ? "s" : ""} para repasar`,
    r.quiz && `${r.quiz} pregunta${r.quiz > 1 ? "s" : ""} que fallaste`,
    r.sql && `${r.sql} ejercicio${r.sql > 1 ? "s" : ""} SQL para repetir`,
  ].filter(Boolean);
  const queToca = partes.length ? "Te toca: " + partes.join(" · ") + (r.nuevas ? " · y después cosas nuevas" : "") : r.nuevas ? "Te toca: cosas nuevas" : "Ya hiciste lo de hoy: lo que sigue es extra";
  const flojos = C.puntosFlojos();

  h(`<section class="stats">
    <div><span class="big">🔥 ${rachaActual()}</span><small>días de racha</small></div>
    <div><span class="big">⭐ ${xpHoy()}</span><small>XP hoy</small></div>
    <div><span class="big">🎯 ${S.diario.dia === dayStr() ? S.diario.pasos || 0 : 0}</span><small>pasos hoy</small></div>
  </section>
  <a class="card seguir-grande" href="#/seguir">
    <span class="titulo">▶️ Seguir</span>
    <span class="sutil">${esc(queToca)}</span>
  </a>
  <a class="card fila" href="#/audio?p=mezcla"><span class="icono">🎧</span><span><b>Audio para el viaje</b><br><span class="sutil">Mezcla del día, con auriculares y pantalla negra</span></span></a>
  ${flojos.length ? `<section class="card"><b>🎯 Tus puntos flojos</b>${flojosHTML(flojos.slice(0, 4))}
    ${flojos.length > 4 ? `<a class="sutil" href="#/mas/progreso">Ver los ${flojos.length}</a>` : ""}</section>` : ""}
  <a class="card nivel-card" href="#/mas/mapa">
    <small>Nivel ${niv.n} de 6 · ${esc(niv.semanas)}</small>
    <b>${esc(niv.nombre)}</b>
    <span class="sutil">🇬🇧 ${esc(niv.en)}<br>⚙️ ${esc(niv.tech)}</span>
  </a>
  <details class="card plan-dia"><summary><b>📋 Plan sugerido · ${nombresDia[dia]}</b> <span class="sutil">(opcional)</span></summary>`);

  for (const b of bloques) {
    h(`<section class="bloque">
      <h3>${esc(b.titulo)}</h3><p class="sutil">${esc(b.nota)}</p>
      ${b.items.map((it) => `<div class="item-plan"><a href="${it.href}">${esc(it.txt)} <small>· ${it.min} min</small></a></div>`).join("")}
    </section>`);
  }
  // los bloques van adentro del <details>
  const det = view.querySelector(".plan-dia");
  view.querySelectorAll(":scope > section.bloque").forEach((b) => det.appendChild(b));

  if (deferredInstall) h(`<button class="btn grande secundario" data-act="instalar">📲 Instalar la app</button>`);

  acciones.cerrarBienvenida = (el) => {
    S.bienvenidaCerrada = true;
    save();
    el.closest(".bienvenida").remove();
  };
  accionVoz();
  acciones.instalar = async () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; router(); } };
}

// Lista de puntos flojos; cada uno se despliega con su explicación, sin cambiar de pantalla.
function flojosHTML(lista) {
  return lista.map((f) => `<details class="flojo"><summary>${f.icono} <b>${esc(f.titulo)}</b><br><span class="sutil">${esc(f.detalle)}</span></summary>
    ${f.correcta ? `<p>✅ ${fmt(f.correcta)}</p>${f.exp ? `<p class="sutil">${fmt(f.exp)}</p>` : ""}` : ""}
    ${f.ver.map(explicacionHTML).join("")}</details>`).join("");
}

// ---------------- SEGUIR ----------------
// Un solo botón: la app decide qué toca (repasos, lo que fallaste y después lo nuevo).
let modoViaje = false;
const saltados = new Set();

function vSeguir() {
  accionVoz();
  const contarPaso = (nuevo) => { const d = diario(); d.pasos = (d.pasos || 0) + 1; if (nuevo) d.nuevos++; save(); };
  const encabezado = () => volver("#/hoy", "Hoy") + `<div class="seguir-top"><h2 class="titulo-seccion">▶️ Seguir</h2>
    <button class="chip ${modoViaje ? "activo" : ""}" data-act="viaje">🚇 Modo viaje${modoViaje ? ": sí" : ""}</button></div>
    ${modoViaje ? `<p class="sutil">En modo viaje no aparecen ejercicios que necesitan teclado o hablar en voz alta.</p>` : ""}`;
  acciones.viaje = () => { modoViaje = !modoViaje; render(); };

  const render = () => {
    tts.parar();
    const p = C.siguientePaso({ viaje: modoViaje, saltar: saltados });
    view.innerHTML = encabezado();
    const etiqueta = (txt) => `<div class="progreso-sesion">${txt}</div>`;

    if (p.tipo === "fin") {
      h(`<section class="card centro"><div class="emoji-grande">🎉</div><h3>¡Terminaste lo de hoy!</h3>
        <p class="sutil">Mañana vuelven los repasos que te tocan. Si querés más, escuchá audio o practicá libre.</p>
        <a class="btn grande" href="#/audio?p=mezcla">🎧 Audio</a>
        <a class="btn secundario" href="#/practicar">Practicar libre</a></section>`);
      return;
    }

    if (p.tipo === "tarjeta") {
      const M = C.MAZOS[p.mazo], x = p.item;
      let mostrando = false;
      const pintar = () => {
        view.innerHTML = encabezado() + etiqueta(`${p.repaso ? "🔁 Repaso" : "✨ Nueva"} · ${M.icono} ${esc(M.nombre)}`) +
          `<section class="card tarjeta">${frente(p.mazo, x)}${mostrando ? `<hr>${dorso(p.mazo, x)}` : ""}</section>
          <div class="botonera">${mostrando
            ? `<button class="btn mal" data-act="g" data-g="0">Otra vez</button><button class="btn bien" data-act="g" data-g="1">Bien</button><button class="btn facil" data-act="g" data-g="2">Fácil</button>`
            : `<button class="btn grande" data-act="mostrar">Mostrar respuesta</button>`}</div>`;
        if (p.mazo === "frases" && !mostrando) tts.decir(x.en, { lang: "en" });
      };
      acciones.mostrar = () => { mostrando = true; pintar(); };
      acciones.g = (el) => {
        const g = Number(el.dataset.g);
        const nueva = !vista(x.id);
        if (nueva) contarNuevo(p.mazo);
        calificar(x.id, g);
        addXP(g > 0 ? 3 : 2);
        contarPaso(nueva);
        render();
      };
      pintar();
      return;
    }

    if (p.tipo === "quiz") {
      h(etiqueta(p.repaso ? "🔁 Una pregunta que fallaste" : "❓ Pregunta nueva") + `<div id="quiz"></div>`);
      if (!p.repaso) { diario().quiz++; save(); }
      correrQuiz($("#quiz"), [p.item], null, (ok) => { if (ok) addXP(5); contarPaso(!p.repaso); render(); });
      return;
    }

    // SQL, diálogo o speaking: se hacen en su pantalla y vuelven acá.
    const x = p.item;
    const info = {
      sql: { icono: "🧪", que: p.repaso ? "Ejercicio SQL para repetir sin ayuda" : "Ejercicio SQL nuevo", titulo: x.titulo, sub: x.enunciado, href: `#/sql/${x.id}?seguir=1`, nota: "Necesita teclado." },
      dialogo: { icono: "🎭", que: "Diálogo para escuchar", titulo: x.titulo, sub: x.contexto, href: `#/dialogo/${x.id}?seguir=1`, nota: "Con auriculares; sirve en el viaje." },
      speaking: { icono: "🗣️", que: "Práctica de speaking", titulo: x.titulo, sub: x.prompt, href: `#/speaking/${x.id}?seguir=1`, nota: "Hablando en voz alta o murmurando." },
    }[p.tipo];
    h(etiqueta(`${info.icono} ${info.que}`) + `<section class="card"><h3>${esc(info.titulo)}</h3><p>${fmt(info.sub)}</p><p class="sutil">${info.nota}</p></section>
      <a class="btn grande" href="${info.href}" data-act="ir">Hacerlo ahora</a>
      <button class="btn secundario" data-act="saltar">Ahora no</button>`);
    acciones.ir = () => { if (!p.repaso) contarPaso(true); location.hash = info.href; };
    acciones.saltar = () => { saltados.add(p.tipo); render(); };
  };
  alSalir(() => tts.parar());
  render();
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
      <span class="icono">${p.icono}</span>
      <span><b>${esc(p.nombre)}</b> <small>${p.min}</small><br><span class="sutil">${esc(p.desc)}</span></span>
    </button>`).join("")}
  <p class="sutil nota">💡 La voz se corta si se apaga la pantalla. Usá <b>🌑 Pantalla negra</b>: la pantalla queda encendida pero negra (gasta muy poca batería) y los toques accidentales en el bolsillo no hacen nada.</p>`);

  const pintar = () => {
    const P = player.P;
    const el = $("#reproductor");
    if (!el) return;
    if (!P.items.length) {
      el.innerHTML = `<p class="sutil">Elegí un programa de abajo para empezar. 🎧</p>`;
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
        <button data-act="ant" aria-label="Comienzo de la parte o parte anterior">⏮</button>
        <button class="salto" data-act="atras10" aria-label="Retroceder 10 segundos">↺<small>10</small></button>
        <button class="play" data-act="play" aria-label="Reproducir o pausar">${P.sonando ? "⏸" : "▶️"}</button>
        <button class="salto" data-act="adelante10" aria-label="Adelantar 10 segundos">↻<small>10</small></button>
        <button data-act="sig" aria-label="Parte siguiente">⏭</button>
      </div>
      <div class="controles chicos">
        <button data-act="negro">🌑 Pantalla negra</button>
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
    <div class="zonas"><div data-z="ant">⏮</div><div data-z="play">⏯</div><div data-z="sig">⏭</div></div>
    <div class="zonas zonas-salto"><div data-z="atras10">↺ 10</div><div data-z="adelante10">10 ↻</div></div>
    <div class="texto-negro"></div>
    <div class="pista-negro">Mantené apretado cualquier zona para usarla</div>`;
  document.body.appendChild(ov);
  document.documentElement.requestFullscreen?.().catch(() => {});
  const txt = ov.querySelector(".texto-negro");
  const pintar = () => { txt.textContent = (player.P.sonando ? "" : "⏸ ") + (player.P.paso || ""); };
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
  h(`<h2 class="titulo-seccion">Tarjetas <small class="sutil">(repetición espaciada)</small></h2>`);
  for (const [id, m] of Object.entries(C.MAZOS)) {
    const e = C.estadoMazo(id);
    h(`<a class="card mazo" href="#/tarjetas/${id}">
      <span class="icono">${m.icono}</span>
      <span class="mazo-info"><b>${esc(m.nombre)}</b>
        <span class="sutil">${e.vencidas} para repasar · ${e.nuevasDisp} nuevas · ${e.aprendidas}/${e.total} aprendidas</span>
        ${barra(e.aprendidas, e.total)}
      </span>
      ${e.vencidas + e.nuevasDisp > 0 ? `<span class="badge">${e.vencidas + e.nuevasDisp}</span>` : ""}
    </a>`);
  }
  const req = C.requisitosJefe(S.nivel);
  h(`<h2 class="titulo-seccion">Más práctica</h2>
    <a class="card fila" href="#/quiz"><span class="icono">❓</span><span><b>Quiz</b><br><span class="sutil">10 preguntas rápidas, con una mano</span></span></a>
    <a class="card fila" href="#/dialogos"><span class="icono">🎭</span><span><b>Diálogos</b><br><span class="sutil">Listening con situaciones reales de trabajo</span></span></a>
    <a class="card fila" href="#/speaking"><span class="icono">🗣️</span><span><b>Speaking</b><br><span class="sutil">Hablá y medí tus palabras por minuto</span></span></a>
    <a class="card fila ${req.listo ? "brilla" : ""}" href="#/jefe"><span class="icono">👑</span><span><b>Jefe del nivel ${S.nivel}</b><br><span class="sutil">${req.listo ? "¡Estás listo para el desafío!" : "Completá los requisitos para desafiarlo"}</span></span></a>`);
}

function vTarjetas(params, mazo) {
  if (!C.MAZOS[mazo]) { location.hash = "#/practicar"; return; }
  const M = C.MAZOS[mazo];
  let cola = params.extra ? C.sesionExtra(mazo) : C.sesionTarjetas(mazo);
  let i = 0, mostrando = false, hechas = 0;
  accionVoz();

  const render = () => {
    view.innerHTML = volver("#/practicar") + `<h2 class="titulo-seccion">${M.icono} ${esc(M.nombre)}</h2>`;
    if (i >= cola.length) {
      h(`<section class="card centro">
        <div class="emoji-grande">🎉</div>
        <h3>${hechas ? `¡Listo! Repasaste ${hechas} tarjeta${hechas === 1 ? "" : "s"}.` : "No hay tarjetas para hoy en este mazo."}</h3>
        <p class="sutil">Las que marcaste «Otra vez» vuelven en 10 minutos. Las demás, cuando estés por olvidarlas.</p>
        <a class="btn grande" href="#/practicar">Volver</a>
        <a class="btn secundario" href="#/tarjetas/${mazo}?extra=1" data-act="extra">Adelantar repaso (extra)</a>
      </section>`);
      acciones.extra = () => { cola = C.sesionExtra(mazo); i = 0; hechas = 0; mostrando = false; render(); };
      return;
    }
    const x = cola[i];
    const nueva = !vista(x.id);
    h(`<div class="progreso-sesion">${i + 1} / ${cola.length} ${nueva ? '<span class="tag">nueva</span>' : ""}</div>
      <section class="card tarjeta">${frente(mazo, x)}${mostrando ? `<hr>${dorso(mazo, x)}` : ""}</section>
      <div class="botonera">
      ${mostrando
        ? `<button class="btn mal" data-act="g" data-g="0">Otra vez</button>
           <button class="btn bien" data-act="g" data-g="1">Bien</button>
           <button class="btn facil" data-act="g" data-g="2">Fácil</button>`
        : `<button class="btn grande" data-act="mostrar">Mostrar respuesta</button>`}
      </div>`);
    if (mazo === "frases" && !mostrando) tts.decir(x.en, { lang: "en" });
  };

  acciones.mostrar = () => { mostrando = true; render(); };
  acciones.g = (el) => {
    const g = Number(el.dataset.g);
    const x = cola[i];
    if (!vista(x.id)) contarNuevo(mazo);
    calificar(x.id, g);
    addXP(g > 0 ? 3 : 2);
    hechas++;
    if (g === 0) cola.push(x);
    i++;
    mostrando = false;
    render();
  };
  render();
}

function frente(mazo, x) {
  if (mazo === "frases") return `<div class="frente-en">${esc(x.en)} ${botonVoz(x.en)}</div><div class="ejemplo">${esc(x.ex)} ${botonVoz(x.ex)}</div><p class="sutil">¿Qué significa? Pensalo y después mostrá la respuesta.</p>`;
  if (mazo === "errores") return `<p class="sutil">¿Cómo lo dirías en inglés?</p><div class="frente-es">🇦🇷 ${esc(x.es)}</div>`;
  return `<div class="tema-tag">${esc(C.TEMAS[x.tema] || x.tema)}</div><div class="frente-es">${esc(x.q)}</div><p class="sutil">Intentá responder en voz baja antes de mirar.</p>`;
}
function dorso(mazo, x) {
  if (mazo === "frases") return `<div class="dorso-es">🇦🇷 ${esc(x.es)}</div><div class="sutil">${esc(x.exEs)}</div>`;
  if (mazo === "errores") return `<div class="correcto">✅ ${esc(x.bien)} ${botonVoz(x.bien.split(" / ")[0])}</div><div class="incorrecto">❌ ${esc(x.mal)}</div><p>${esc(x.por)}</p>`;
  return `<div class="respuesta">${fmt(x.a)}</div>
    <details class="en-ingles"><summary>🇬🇧 Escuchalo en inglés</summary>
      <p><b>${esc(x.qen)}</b></p><p>${esc(x.en)}</p>${botonVoz(x.en, "en", "🔊 Escuchar")}
    </details>`;
}

// ---------------- QUIZ ----------------
function vQuiz(params) {
  const temas = { "": "Todo", sql: "SQL", rest: "HTTP/REST", java: "Java", spring: "Spring", conc: "Concurrencia", en: "Inglés", devops: "DevOps", sec: "Seguridad", git: "Git", arq: "Arquitectura" };
  const disponibles = Object.keys(temas).filter((t) => !t || C.QUIZ.some((q) => q.tema === t && C.desbloqueado(q)));
  h(volver("#/practicar") + `<h2 class="titulo-seccion">❓ Quiz</h2>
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
  if (!preguntas.length) { cont.innerHTML = `<p class="sutil">No hay preguntas desbloqueadas para este tema todavía.</p>`; return; }
  const render = () => {
    if (i >= preguntas.length && alTerminar) { alTerminar(ok); return; }
    if (i >= preguntas.length) {
      const pct = Math.round((100 * ok) / preguntas.length);
      cont.innerHTML = `<section class="card centro"><div class="emoji-grande">${pct >= 80 ? "🏆" : pct >= 50 ? "💪" : "📚"}</div>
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
      ${respondida ? `<button class="btn grande" data-act="sig">${alTerminar && i === preguntas.length - 1 ? "Seguir →" : "Siguiente →"}</button>` : ""}`;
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
  h(volver("#/practicar") + `<h2 class="titulo-seccion">👑 Jefe del nivel ${n}</h2>
    <section class="card"><b>${esc(niv.nombre)}</b>
    <p class="sutil">Para pasar de nivel tenés que cumplir los requisitos y después ganarle al jefe: responder bien el 80 % de sus preguntas.</p>
    ${r.req.map((x) => `<div class="req ${x.hecho >= x.meta ? "ok" : ""}"><span>${x.hecho >= x.meta ? "✅" : "⬜"} ${esc(x.txt)}</span><small>${Math.min(x.hecho, x.meta)}/${x.meta}</small></div>`).join("")}
    </section><div id="pelea"></div>`);
  if (n > 6 || !r.preguntas) {
    $("#pelea").innerHTML = `<section class="card centro"><p>El contenido de este nivel está en camino. 🚧 Mientras tanto, seguí con el repaso y el proyecto.</p></section>`;
    return;
  }
  if (!r.listo) { $("#pelea").innerHTML = `<p class="sutil centro">Todavía no. ¡Seguí practicando! 💪</p>`; return; }
  $("#pelea").innerHTML = `<button class="btn grande brilla" data-act="pelear">⚔️ ¡Desafiar al jefe!</button>`;
  acciones.pelear = () => {
    const preguntas = shuffle(C.QUIZ.filter((q) => q.n === n)).slice(0, 12);
    correrQuiz($("#pelea"), preguntas, (ok, total) => {
      const gano = ok / total >= 0.8;
      if (gano) {
        S.jefes[n] = { fecha: dayStr(), puntaje: ok + "/" + total };
        if (S.nivel < 6) S.nivel++;
        save();
        addXP(100);
        return `<h3>🏆 ¡Le ganaste al jefe!</h3><p>Desbloqueaste el nivel ${S.nivel}: <b>${esc(nivelActual().nombre)}</b>. Hay frases, conceptos, diálogos y ejercicios nuevos.</p><a class="btn grande" href="#/hoy">Ver el plan</a>`;
      }
      addXP(ok * 2);
      return `<p>Necesitás ${Math.ceil(total * 0.8)}. Repasá lo que fallaste con el quiz y volvé a intentarlo. 💪</p><a class="btn grande" href="#/jefe" data-act="reintentar">Reintentar</a>`;
    });
    acciones.reintentar = () => router();
  };
}

// ---------------- DIÁLOGOS ----------------
function vDialogos() {
  h(volver("#/practicar") + `<h2 class="titulo-seccion">🎭 Diálogos</h2>
    <p class="sutil">Primero escuchá <b>sin leer</b>. Después respondé las preguntas y recién ahí mirá el texto.</p>`);
  for (const d of C.DIALOGOS) {
    const ok = C.desbloqueado(d);
    const r = S.dialogos[d.id];
    h(ok
      ? `<a class="card fila" href="#/dialogo/${d.id}"><span class="icono">${r ? "✅" : "🎧"}</span><span><b>${esc(d.titulo)}</b><br><span class="sutil">${esc(d.contexto)}${r ? ` · mejor: ${r.aciertos}/${r.total}` : ""}</span></span></a>`
      : `<div class="card fila bloqueado"><span class="icono">🔒</span><span><b>${esc(d.titulo)}</b><br><span class="sutil">Nivel ${d.n}</span></span></div>`);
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
    view.innerHTML = volverA(params, "#/dialogos") + `<h2 class="titulo-seccion">🎭 ${esc(d.titulo)}</h2>
      <p class="sutil">${esc(d.contexto)}</p>
      <div class="controles">
        <button class="btn grande" data-act="escuchar">${sonando ? "⏹ Parar" : "▶️ Escuchar"}</button>
        <button class="btn secundario" data-act="lento">🐢 Más lento</button>
      </div>
      <h3>Preguntas</h3>
      ${preguntas.map((p, qi) => `<section class="card"><div class="pregunta">${esc(p.q)} ${botonVoz(p.q)}</div>
        <div class="opciones">${p.opsMez.map((o, k) => {
          const r = respuestas[qi];
          const cls = r != null ? (o.ok ? "ok" : r === k ? "mal" : "") : "";
          return `<button class="opcion ${cls}" data-act="resp" data-q="${qi}" data-k="${k}" ${r != null ? "disabled" : ""}>${esc(o.t)}</button>`;
        }).join("")}</div></section>`).join("")}
      <button class="btn secundario" data-act="texto">${verTexto ? "Ocultar texto" : "📄 Mostrar texto y vocabulario"}</button>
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
  h(volver("#/practicar") + `<h2 class="titulo-seccion">🗣️ Speaking</h2>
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
      ? `<a class="card fila" href="#/speaking/${s.id}"><span class="icono">${intentos.length ? "✅" : "🎙️"}</span><span><b>${esc(s.titulo)}</b><br><span class="sutil">${s.seg} s${intentos.length ? ` · ${intentos.length} intento(s)${mejor ? ` · mejor ${mejor} ppm` : ""}` : ""}</span></span></a>`
      : `<div class="card fila bloqueado"><span class="icono">🔒</span><span><b>${esc(s.titulo)}</b><br><span class="sutil">Nivel ${s.n}</span></span></div>`);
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
    view.innerHTML = volverA(params, "#/speaking") + `<h2 class="titulo-seccion">🗣️ ${esc(s.titulo)}</h2>
      <section class="card"><div class="frente-en">${esc(s.prompt)} ${botonVoz(s.prompt)}</div>
        <p class="sutil">🎯 Objetivo: hablar ~${s.seg} segundos sin cortar.</p>
        <p>💡 ${esc(s.tip)}</p>
        <div class="chips-frases">${s.chunks.map((c) => `<span class="chip-frase">${esc(c)}</span>`).join("")}</div>
      </section>
      <section class="card centro" id="grabacion">
        ${estado === "grabando"
          ? `<div class="rec">🔴 ${seg} s</div><p class="transcripcion">${esc(finales.join(" "))} <i>${esc(interino)}</i></p><button class="btn grande mal" data-act="parar">⏹ Terminar</button>`
          : `<button class="btn grande" data-act="grabar">🎙️ ${resultado ? "Intentar de nuevo" : "Empezar a hablar"}</button>
             ${SR ? "" : `<p class="sutil">Tu navegador no transcribe voz: vas a poder grabarte y escucharte (sin medir palabras por minuto).</p>`}`}
        ${resultado ? `<div class="resultado-speak">
            ${resultado.wpm ? `<div class="stats"><div><span class="big">${resultado.wpm}</span><small>palabras/min</small></div><div><span class="big">${resultado.palabras}</span><small>palabras</small></div><div><span class="big">${resultado.seg} s</span><small>duración</small></div></div>
              <p class="sutil">${resultado.wpm >= 120 ? "🚀 ¡Ritmo nativo!" : resultado.wpm >= 90 ? "👍 Buen ritmo, seguí así." : "🐢 Todavía lento: usá más frases hechas y no busques la palabra perfecta."}</p>
              <p class="transcripcion"><b>Lo que entendió el celular:</b> ${esc(resultado.texto || "(nada)")}</p>
              <p class="sutil">Si entendió mal algo, puede ser la pronunciación... o el ruido. 😉</p>` : ""}
            ${audioUrl ? `<audio controls src="${audioUrl}"></audio>` : ""}
          </div>` : ""}
      </section>
      <button class="btn secundario" data-act="modelo">${verModelo ? "Ocultar respuesta modelo" : "👀 Ver respuesta modelo"}</button>
      ${verModelo ? `<section class="card"><p>${esc(s.modelo)}</p>${botonVoz(s.modelo, "en", "🔊 Escuchar (para repetir atrás: shadowing)")}</section>` : ""}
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
    tick = setInterval(() => { const r = $(".rec"); if (r) r.textContent = "🔴 " + Math.round((Date.now() - t0) / 1000) + " s"; }, 500);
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
  return `<details class="esquema"><summary>📋 Ver tablas</summary>${TABLAS.map((t) => `<p><b>${t.t}</b>(${esc(t.cols)})<br><span class="sutil">${esc(t.desc)}</span></p>`).join("")}
    <p class="sutil">Motor: SQLite. Fecha de hace N días: <code>datetime('now', '-N days')</code>. Fecha sin hora: <code>date(columna)</code>.</p></details>`;
}

function vSqlLista() {
  const total = C.EJERCICIOS.length, hechos = C.EJERCICIOS.filter((e) => C.sqlEstado(e.id) === "limpio").length;
  const aRepasar = C.EJERCICIOS.filter((e) => C.sqlEstado(e.id) === "repasar").length;
  h(`<h2 class="titulo-seccion">🧪 Laboratorio SQL</h2>
    <p class="sutil">Una base real (SQLite) dentro del celular, con cámaras, infracciones y reviews. Funciona sin internet. Ideal para tu hora en casa.</p>
    ${barra(hechos, total)}<p class="sutil">${hechos}/${total} resueltos sin ayuda${aRepasar ? ` · 🔁 ${aRepasar} para repetir otro día` : ""}</p>
    <a class="card fila" href="#/sql/sandbox"><span class="icono">🏖️</span><span><b>Sandbox</b><br><span class="sutil">Escribí cualquier consulta y mirá qué devuelve</span></span></a>
    ${esquemaHTML()}`);
  for (const niv of [1, 2]) {
    h(`<h3>Nivel ${niv}</h3>`);
    for (const e of C.EJERCICIOS.filter((x) => x.n === niv)) {
      const ok = C.desbloqueado(e);
      const est = C.sqlEstado(e.id);
      const repHoy = est === "repasar" && S.sql[e.id].fecha === dayStr();
      const sub = est === "repasar" ? (repHoy ? "Resuelto con ayuda · repetilo otro día sin ayuda" : "🔁 Ya podés repetirlo: sin pista ni solución") : e.enunciado.split("\n")[0].slice(0, 90);
      h(ok
        ? `<a class="card fila" href="#/sql/${e.id}"><span class="icono">${est === "limpio" ? "✅" : est === "repasar" ? "🔁" : "⬜"}</span><span><b>${esc(e.titulo)}</b><br><span class="sutil">${esc(sub)}</span></span></a>`
        : `<div class="card fila bloqueado"><span class="icono">🔒</span><span><b>${esc(e.titulo)}</b></span></div>`);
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
  const limpio = () => C.sqlEstado(e.id) === "limpio";
  const ayuda = () => ayudaHTML(C.ayudaSql(e.id));
  h(volverA(params, "#/sql") + `<h2 class="titulo-seccion">🧪 ${esc(e.titulo)}</h2>
    <section class="card"><p>${fmt(e.enunciado)}</p>${esquemaHTML()}</section>
    ${repite ? `<section class="card aviso">🔁 <b>Repaso:</b> lo resolviste con ayuda otro día. Hacelo de nuevo de memoria, sin pista ni solución, para que cuente para el jefe.</section>` : ""}
    ${editorHTML("ed", leerBorradores()[e.id])}
    <div class="botonera">
      <button class="btn grande" data-act="correr">▶️ Ejecutar y corregir</button>
    </div>
    <div class="botonera">
      <button class="btn secundario" data-act="pista">💡 Pista</button>
      <button class="btn secundario" data-act="solucion">👀 Solución</button>
    </div>
    ${limpio() ? "" : `<p class="sutil">Si usás la pista o la solución, el ejercicio cuenta hoy, pero vas a tener que repetirlo otro día sin ayuda para que valga para el jefe.</p>`}
    <div id="salida"></div>`);
  accionTeclas("ed");
  const ed = $("#ed");
  ed.addEventListener("input", () => guardarBorrador(e.id, ed.value));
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
      salida.innerHTML = `<section class="card error"><b>❌ Error</b><pre>${esc(r.motivo)}</pre></section>${ayuda()}`;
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
      <b>${r.correcto ? "✅ ¡Correcto!" : "🤔 Todavía no"}</b>
      ${r.correcto ? "" : `<p>${esc(r.motivo || "")}</p>`}
      ${r.correcto && C.sqlEstado(e.id) === "repasar" ? `<p>🔁 Cuenta como resuelto con ayuda. Repetilo otro día, sin pista ni solución, para que valga para el jefe.</p>` : ""}
      ${e.tipo === "check" && r.u.cambios ? `<p class="sutil">Filas modificadas: ${r.u.cambios}</p>` : ""}
      ${tablaHTML(mostrado)}
      <p class="sutil">⏱ ${r.u.ms.toFixed(1)} ms</p>
      ${r.correcto && params.seguir ? botonSeguir : r.correcto && sig && C.desbloqueado(sig) ? `<a class="btn grande" href="#/sql/${sig.id}">Siguiente ejercicio →</a>` : ""}
    </section>${r.correcto ? "" : ayuda()}`;
  };
  const marcarAyuda = (tipo) => {
    if (limpio()) return;
    const st = S.sql[e.id] || {};
    S.sql[e.id] = { ...st, ayuda: hoy, ayudaTipo: st.ayuda === hoy && st.ayudaTipo === "solucion" ? "solucion" : tipo };
    save();
  };
  acciones.pista = () => { marcarAyuda("pista"); salida.innerHTML = `<section class="card"><b>💡 Pista</b><p>${fmt(e.pista)}</p></section>${ayuda()}`; };
  acciones.solucion = () => {
    if (!limpio() && intentos < 2 && !confirm("¿Seguro? Intentalo al menos dos veces antes: equivocarse es donde se aprende.")) return;
    marcarAyuda("solucion");
    salida.innerHTML = `<section class="card"><b>👀 Solución</b><pre><code>${esc(e.solucion)}</code></pre>
      <button class="btn secundario" data-act="copiar">Copiar al editor</button>
      <p class="sutil">Leela, entendé cada parte, borrala y escribila de memoria.</p></section>${ayuda()}`;
  };
  acciones.copiar = () => { ed.value = e.solucion; guardarBorrador(e.id, ed.value); };
  motorSQL().catch(() => {}); // precargar
}

function vSandbox() {
  h(volver("#/sql") + `<h2 class="titulo-seccion">🏖️ Sandbox SQL</h2>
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
      ? (r.todos.length ? r.todos.map((x) => tablaHTML(x)).join("") : `<p class="sutil">OK · filas modificadas: ${r.cambios}</p>`) + `<p class="sutil">⏱ ${r.ms.toFixed(1)} ms</p>`
      : `<section class="card error"><pre>${esc(r.error)}</pre></section>`;
  };
}

// ---------------- MÁS ----------------
function vMas() {
  h(`<h2 class="titulo-seccion">Más</h2>
    <a class="card fila" href="#/mas/mapa"><span class="icono">🗺️</span><span><b>Mapa de 6 meses</b><br><span class="sutil">Niveles, temas y jefes</span></span></a>
    <a class="card fila" href="#/mas/proyecto"><span class="icono">🛠️</span><span><b>Proyecto de fin de semana</b><br><span class="sutil">${esc(PROYECTO.nombre)}: tu portfolio, semana a semana</span></span></a>
    <a class="card fila" href="#/mas/progreso"><span class="icono">📈</span><span><b>Progreso</b><br><span class="sutil">XP, racha, velocidad al hablar</span></span></a>
    <a class="card fila" href="#/mas/recursos"><span class="icono">🎙️</span><span><b>Podcasts recomendados</b><br><span class="sutil">Para el resto del viaje</span></span></a>
    <a class="card fila" href="#/mas/ajustes"><span class="icono">⚙️</span><span><b>Ajustes</b><br><span class="sutil">Voz, velocidad, backup</span></span></a>
    ${deferredInstall ? `<button class="btn grande secundario" data-act="instalar">📲 Instalar la app</button>` : ""}`);
  acciones.instalar = async () => { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; router(); } };
}

function vMapa() {
  h(volver("#/mas") + `<h2 class="titulo-seccion">🗺️ Mapa</h2>`);
  for (const n of C.NIVELES) {
    const estado = n.n < S.nivel ? "superado" : n.n === S.nivel ? "actual" : "bloqueado";
    const icon = estado === "superado" ? "✅" : estado === "actual" ? "📍" : "🔒";
    h(`<section class="card nivel ${estado}"><div class="nivel-head"><span class="icono">${icon}</span><span><small>Nivel ${n.n} · ${esc(n.semanas)}</small><br><b>${esc(n.nombre)}</b></span></div>
      <p>🇬🇧 ${esc(n.en)}</p><p>⚙️ ${esc(n.tech)}</p>
      ${S.jefes[n.n] ? `<p class="sutil">👑 Jefe vencido el ${S.jefes[n.n].fecha} (${S.jefes[n.n].puntaje})</p>` : ""}
      ${estado === "actual" ? `<a class="btn secundario" href="#/jefe">Ver requisitos del jefe</a>` : ""}
    </section>`);
  }
  h(`<p class="sutil">Los niveles 5 y 6 tienen menos contenido por ahora: se va sumando a medida que avances.</p>`);
}

function vProyecto() {
  const totalT = PROYECTO.semanas.reduce((a, s) => a + s.tareas.length, 0);
  const hechas = PROYECTO.semanas.reduce((a, s) => a + s.tareas.filter((_, i) => S.proyecto[s.id]?.[i]).length, 0);
  h(volver("#/mas") + `<h2 class="titulo-seccion">🛠️ ${esc(PROYECTO.nombre)}</h2>
    <section class="card"><p>${esc(PROYECTO.idea)}</p><p class="sutil">Una semana = una entrega. Todo en inglés: código, commits y README. Cada tarea te da una historia para la entrevista.</p>
    ${barra(hechas, totalT)}<p class="sutil">${hechas}/${totalT} tareas</p></section>`);
  const actual = PROYECTO.semanas.find((s) => s.tareas.some((_, i) => !S.proyecto[s.id]?.[i]));
  PROYECTO.semanas.forEach((s, k) => {
    const n = s.tareas.filter((_, i) => S.proyecto[s.id]?.[i]).length;
    h(`<details class="card semana" ${s === actual ? "open" : ""}><summary><b>Semana ${k + 1}: ${esc(s.titulo)}</b> <small>${n}/${s.tareas.length}</small></summary>
      ${s.tareas.map((t, i) => `<label class="tarea"><input type="checkbox" data-s="${s.id}" data-i="${i}" ${S.proyecto[s.id]?.[i] ? "checked" : ""}> ${esc(t)}</label>`).join("")}
      <p class="sutil">📚 Aprendés: ${esc(s.aprendes)}</p>
      <p class="frase-entrevista">🎤 «${esc(s.frase)}» ${botonVoz(s.frase)}</p>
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
  h(volver("#/mas") + `<h2 class="titulo-seccion">📈 Progreso</h2>
    <section class="stats">
      <div><span class="big">🔥 ${rachaActual()}</span><small>racha</small></div>
      <div><span class="big">⭐ ${S.xp}</span><small>XP total</small></div>
      <div><span class="big">🎧 ${Math.round((S.audioSeg || 0) / 60)}</span><small>min de audio</small></div>
    </section>
    <section class="card"><b>XP de los últimos 14 días</b>
      <div class="grafico">${dias.map((d) => `<div class="col"><div style="height:${(100 * (S.xpDia[d] || 0)) / max}%"></div><small>${d.slice(8)}</small></div>`).join("")}</div>
    </section>
    <section class="card">
      <div class="req"><span>👆 Tarjetas aprendidas</span><small>${aprendidas}/${todas.length}</small></div>${barra(aprendidas, todas.length)}
      <div class="req"><span>🧪 Ejercicios SQL</span><small>${sqlOk}/${C.EJERCICIOS.length}</small></div>${barra(sqlOk, C.EJERCICIOS.length)}
      <div class="req"><span>🎭 Diálogos completados</span><small>${Object.keys(S.dialogos).length}/${C.DIALOGOS.length}</small></div>${barra(Object.keys(S.dialogos).length, C.DIALOGOS.length)}
      <div class="req"><span>🗣️ Prácticas de speaking</span><small>${S.speak.length}</small></div>
    </section>
    ${(() => { const f = C.puntosFlojos(); return f.length ? `<section class="card"><b>🎯 Tus puntos flojos</b><p class="sutil">Tocá uno para ver la explicación. Salen de la lista cuando los resolvés sin ayuda.</p>${flojosHTML(f)}</section>` : ""; })()}
    <section class="card"><b>🗣️ Velocidad al hablar</b>
      ${conWpm.length ? `<p>Primeras 3: <b>${prom(conWpm.slice(0, 3))}</b> ppm → últimas 3: <b>${prom(conWpm.slice(-3))}</b> ppm</p><p class="sutil">Meta: 110–130 palabras por minuto con frases naturales.</p>` : `<p class="sutil">Todavía no hay mediciones. Probá un ejercicio de speaking.</p>`}
    </section>`);
}

function vRecursos() {
  h(volver("#/mas") + `<h2 class="titulo-seccion">🎙️ Para el resto del viaje</h2>
    <p class="sutil">La app cubre ~1 h por viaje. El resto, podcasts reales: buscalos en Spotify o en tu app de podcasts y bajalos con Wi-Fi.</p>
    ${RECURSOS.map((r) => `<section class="card"><b>${esc(r.nombre)}</b><br><small>${esc(r.tipo)} · ${esc(r.nivel)}</small><p>${esc(r.por)}</p></section>`).join("")}
    <section class="card"><b>Consejos</b><ul>${CONSEJOS_LISTENING.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></section>`);
}

function vAjustes() {
  const enV = tts.vocesDe("en"), esV = tts.vocesDe("es");
  const opc = (lista, sel) => `<option value="">Automática</option>` + lista.map((v) => `<option value="${esc(v.name)}" ${v.name === sel ? "selected" : ""}>${esc(v.name)} (${esc(v.lang)})</option>`).join("");
  h(volver("#/mas") + `<h2 class="titulo-seccion">⚙️ Ajustes</h2>
    <section class="card form">
      <label>Voz en inglés<select id="vEn">${opc(enV, S.cfg.voiceEn)}</select></label>
      <button class="btn secundario" data-act="probarEn">🔊 Probar</button>
      <label>Voz en español<select id="vEs">${opc(esV, S.cfg.voiceEs)}</select></label>
      <button class="btn secundario" data-act="probarEs">🔊 Probar</button>
      ${enV.length ? "" : `<p class="sutil">No se encontraron voces en inglés. Instalá «English (United States)» en el motor de texto a voz de Google (Ajustes de Android).</p>`}
      <label>Velocidad del inglés: <b id="lRate">${S.cfg.rate}×</b><input type="range" id="rate" min="0.6" max="1.4" step="0.05" value="${S.cfg.rate}"></label>
      <label>Pausas para pensar y repetir: <b id="lPausa">${S.cfg.pausa}×</b><input type="range" id="pausa" min="0.6" max="1.8" step="0.1" value="${S.cfg.pausa}"></label>
      <label>Tarjetas nuevas por día: <b id="lNuevos">${S.cfg.nuevosPorDia}</b><input type="range" id="nuevos" min="3" max="30" step="1" value="${S.cfg.nuevosPorDia}"></label>
      <label class="switch"><input type="checkbox" id="esPrimero" ${S.cfg.esPrimero ? "checked" : ""}> Conceptos de audio: primero en español</label>
      <label class="switch"><input type="checkbox" id="mediaSession" ${S.cfg.mediaSession ? "checked" : ""}> Controles con botones de auriculares (experimental)</label>
    </section>
    <section class="card form">
      <label>Nivel actual (manual)<select id="nivel">${C.NIVELES.map((n) => `<option value="${n.n}" ${n.n === S.nivel ? "selected" : ""}>${n.n}. ${esc(n.nombre)}</option>`).join("")}</select></label>
      <p class="sutil">Lo normal es subir de nivel ganándole al jefe. Usalo solo si ya dominás un nivel.</p>
    </section>
    <section class="card form">
      <b>Backup del progreso</b>
      <p class="sutil">Todo se guarda solo en este celular. Si borrás los datos de Chrome, se pierde.</p>
      <button class="btn secundario" data-act="exportar">⬇️ Descargar backup</button>
      <label class="btn secundario">⬆️ Restaurar backup<input type="file" id="importar" accept="application/json,.json" hidden></label>
      <button class="btn mal" data-act="reset">🗑️ Borrar todo el progreso</button>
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
  $("#nivel").addEventListener("change", (e) => { S.nivel = Number(e.target.value); save(); toast("Nivel cambiado"); });
  $("#importar").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { importar(await f.text()); toast("✅ Backup restaurado"); router(); } catch (err) { toast("❌ " + err.message, 3500); }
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
const VERSION = "1.2.0";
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
