// Motor del laboratorio SQL: SQLite real corriendo en el celular (sql.js / WebAssembly), sin internet.
import { SCHEMA, seedSQL } from "./data/sql.js";

let SQL = null;
let base = null; // bytes de la base inicial

function cargarScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = res;
    s.onerror = () => rej(new Error("No se pudo cargar " + src));
    document.head.appendChild(s);
  });
}

export async function iniciar() {
  if (SQL) return;
  if (!window.initSqlJs) await cargarScript("vendor/sql-wasm.js");
  SQL = await window.initSqlJs({ locateFile: (f) => "vendor/" + f });
  const db = new SQL.Database();
  db.exec(SCHEMA);
  db.exec("BEGIN;" + seedSQL() + "COMMIT;");
  base = db.export();
  db.close();
}

// Cada ejecución arranca de una base limpia: podés romper todo sin miedo.
function nuevaBase() {
  return new SQL.Database(base);
}

// Ejecuta SQL y devuelve el último resultado con columnas (o info de cambios).
export function ejecutar(sql, checkSql) {
  const db = nuevaBase();
  try {
    const t0 = performance.now();
    const res = db.exec(sql);
    const ms = performance.now() - t0;
    const cambios = db.getRowsModified();
    let check = null;
    if (checkSql) {
      const c = db.exec(checkSql);
      check = c.length ? c[c.length - 1] : { columns: [], values: [] };
    }
    const ultimo = res.length ? res[res.length - 1] : null;
    return { ok: true, resultado: ultimo, todos: res, cambios, ms, check };
  } catch (e) {
    return { ok: false, error: traducirError(String(e.message || e)) };
  } finally {
    db.close();
  }
}

function traducirError(msg) {
  const pistas = [
    [/no such column: (\S+)/, (m) => `No existe la columna «${m[1]}». Revisá el nombre o el alias de la tabla.`],
    [/no such table: (\S+)/, (m) => `No existe la tabla «${m[1]}». Las tablas son: cameras, employees, infractions, reviews.`],
    [/near "(.*?)": syntax error/, (m) => `Error de sintaxis cerca de «${m[1]}». Revisá comas, comillas y paréntesis.`],
    [/incomplete input/, () => "La consulta está incompleta. ¿Falta cerrar un paréntesis o una comilla?"],
    [/ambiguous column name: (\S+)/, (m) => `La columna «${m[1]}» existe en más de una tabla: usá el alias (ej.: i.${m[1].split(".").pop()}).`],
    [/misuse of aggregate/, () => "No podés usar COUNT/SUM en el WHERE: para filtrar grupos se usa HAVING."],
    [/must appear in the GROUP BY|not an aggregate/, () => "Todo lo que está en el SELECT y no es una agregación tiene que estar en el GROUP BY."],
  ];
  for (const [re, f] of pistas) {
    const m = msg.match(re);
    if (m) return f(m) + "\n(" + msg + ")";
  }
  return msg;
}

const norm = (v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v === null ? null : String(v));
const fila = (r) => JSON.stringify(r.map(norm));

// Compara dos resultados: mismas columnas (en cantidad), mismas filas.
export function compararResultados(a, b, ordenado) {
  if (!a || !b) return { igual: false, motivo: "La consulta no devolvió resultados." };
  if (a.columns.length !== b.columns.length) {
    return { igual: false, motivo: `Devolviste ${a.columns.length} columna(s); se esperaban ${b.columns.length}.` };
  }
  if (a.values.length !== b.values.length) {
    return { igual: false, motivo: `Devolviste ${a.values.length} fila(s); se esperaban ${b.values.length}.` };
  }
  const fa = a.values.map(fila), fb = b.values.map(fila);
  if (!ordenado) { fa.sort(); fb.sort(); }
  for (let i = 0; i < fa.length; i++) {
    if (fa[i] !== fb[i]) {
      return { igual: false, motivo: ordenado ? "Las filas no coinciden (¿el orden es el pedido?)." : "La cantidad de filas coincide, pero los valores no." };
    }
  }
  return { igual: true };
}

export function corregir(ej, sqlUsuario) {
  const u = ejecutar(sqlUsuario, ej.tipo === "check" ? ej.check : null);
  if (!u.ok) return { u, correcto: false, motivo: u.error };
  const s = ejecutar(ej.solucion, ej.tipo === "check" ? ej.check : null);
  const a = ej.tipo === "check" ? u.check : u.resultado;
  const b = ej.tipo === "check" ? s.check : s.resultado;
  if (ej.tipo === "select" && !u.resultado) {
    const motivo = /^\s*(with|select)\b/i.test(sqlUsuario)
      ? "Tu consulta no devolvió ninguna fila. Revisá los filtros: ¿los valores entre comillas están escritos exactamente igual que en la tabla?"
      : "Tu SQL no devolvió una tabla. ¿Falta el SELECT?";
    return { u, correcto: false, motivo };
  }
  const cmp = compararResultados(a, b, !!ej.ordenado);
  return { u, correcto: cmp.igual, motivo: cmp.motivo };
}
