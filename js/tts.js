// Voz: Web Speech API (speechSynthesis). En Android usa las voces de Google
// instaladas en el celular; si están descargadas, funciona sin internet.
import { S } from "./store.js";
import { plain } from "./util.js";

const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
let voces = [];

function cargarVoces() {
  if (synth) voces = synth.getVoices();
}
if (synth) {
  cargarVoces();
  synth.addEventListener?.("voiceschanged", cargarVoces);
}

export const soportado = () => !!synth;
const normLang = (l) => String(l || "").replace("_", "-").toLowerCase();

export function vocesDe(lang) {
  cargarVoces();
  return voces.filter((v) => normLang(v.lang).startsWith(lang));
}

function elegirVoz(lang, preferida) {
  const lista = vocesDe(lang);
  if (!lista.length) return null;
  const pref = lista.find((v) => v.name === preferida);
  if (pref) return pref;
  if (lang === "en") {
    return (
      lista.find((v) => normLang(v.lang) === "en-us" && /google/i.test(v.name)) ||
      lista.find((v) => normLang(v.lang) === "en-us") ||
      lista[0]
    );
  }
  return (
    lista.find((v) => /es-(ar|us|419|mx)/.test(normLang(v.lang))) ||
    lista.find((v) => normLang(v.lang) === "es-es") ||
    lista[0]
  );
}

// Voces alternativas para diálogos (distintos hablantes).
function vozDeHablante(k) {
  const en = vocesDe("en");
  if (en.length <= 1) return elegirVoz("en", S.cfg.voiceEn);
  const base = elegirVoz("en", S.cfg.voiceEn);
  const otras = en.filter((v) => v !== base);
  return k === 0 ? base : otras[(k - 1) % otras.length];
}

// Divide textos largos: Chrome corta las frases muy largas.
function trozos(texto) {
  const t = plain(texto);
  if (t.length <= 180) return [t];
  const partes = t.match(/[^.!?;:]+[.!?;:]*\s*/g) || [t];
  const out = [];
  let acc = "";
  for (const p of partes) {
    if ((acc + p).length > 180 && acc) { out.push(acc.trim()); acc = ""; }
    acc += p;
  }
  if (acc.trim()) out.push(acc.trim());
  return out;
}

let actual = null;

export function parar() {
  if (actual) actual("stop");
  actual = null;
  if (synth) synth.cancel();
}

/**
 * Habla un texto. Devuelve una promesa que se resuelve con "end" o "stop".
 * opts: { lang: "en"|"es", rate, pitch, hablante }
 */
export function decir(texto, opts = {}) {
  const lang = opts.lang || "en";
  if (!synth || !texto) return Promise.resolve("end");
  const partes = trozos(texto);
  const rateBase = lang === "en" ? S.cfg.rate : 1;
  const rate = Math.max(0.5, Math.min(1.6, rateBase * (opts.rate || 1)));
  const voz = opts.hablante != null ? vozDeHablante(opts.hablante) : elegirVoz(lang, lang === "en" ? S.cfg.voiceEn : S.cfg.voiceEs);

  return new Promise((resolve) => {
    let i = 0, terminado = false, timer = null;
    const fin = (r) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(timer);
      if (actual === fin) actual = null;
      resolve(r);
    };
    const siguiente = () => {
      if (terminado) return;
      if (i >= partes.length) return fin("end");
      const u = new SpeechSynthesisUtterance(partes[i++]);
      if (voz) { u.voice = voz; u.lang = voz.lang; } else u.lang = lang === "en" ? "en-US" : "es-AR";
      u.rate = rate;
      u.pitch = opts.pitch || 1;
      // Plan B: a veces Android no dispara onend.
      clearTimeout(timer);
      timer = setTimeout(() => { u._ignorar = true; synth.cancel(); siguiente(); }, 3000 + (u.text.length * 95) / rate);
      u.onend = () => { if (u._ignorar) return; clearTimeout(timer); siguiente(); };
      u.onerror = (e) => {
        if (u._ignorar) return;
        clearTimeout(timer);
        if (e.error === "interrupted" || e.error === "canceled") fin("stop");
        else siguiente();
      };
      synth.speak(u);
    };
    if (actual) actual("stop");
    actual = fin;
    synth.cancel();
    setTimeout(siguiente, 60);
  });
}
