// Laboratorio SQL: base de ejemplo (SQLite) de un sistema de revisión de infracciones + ejercicios.
// tipo "select": se compara el resultado de tu query con el de la solución.
// tipo "check": se ejecuta tu SQL y después la query `check`; se compara con la solución.

export const SCHEMA = `
CREATE TABLE cameras (
  id INTEGER PRIMARY KEY,
  location TEXT NOT NULL,
  zone TEXT NOT NULL
);
CREATE TABLE employees (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  hired_at TEXT NOT NULL
);
CREATE TABLE infractions (
  id INTEGER PRIMARY KEY,
  camera_id INTEGER NOT NULL REFERENCES cameras(id),
  plate TEXT NOT NULL,
  type TEXT NOT NULL,          -- SPEEDING, RED_LIGHT, NO_SEATBELT, PHONE_USE
  status TEXT NOT NULL,        -- PENDING, REVIEWED
  created_at TEXT NOT NULL,    -- 'YYYY-MM-DD HH:MM:SS' (UTC)
  assigned_to INTEGER REFERENCES employees(id)
);
CREATE TABLE reviews (
  id INTEGER PRIMARY KEY,
  infraction_id INTEGER NOT NULL REFERENCES infractions(id),
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  verdict TEXT NOT NULL,       -- VALID, INVALID
  reviewed_at TEXT NOT NULL
);
`;

export const TABLAS = [
  { t: "cameras", cols: "id, location, zone", desc: "8 cámaras. zone: CENTRO, NORTE, SUR, OESTE" },
  { t: "employees", cols: "id, name, hired_at", desc: "6 empleados (uno recién entrado)" },
  { t: "infractions", cols: "id, camera_id, plate, type, status, created_at, assigned_to", desc: "600 infracciones del último año. type: SPEEDING, RED_LIGHT, NO_SEATBELT, PHONE_USE · status: PENDING, REVIEWED" },
  { t: "reviews", cols: "id, infraction_id, employee_id, verdict, reviewed_at", desc: "Una review por infracción revisada. verdict: VALID, INVALID" },
];

// Generador determinístico (misma semilla = mismos datos), con fechas relativas a "ahora".
function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pick(r, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let x = r() * total;
  for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x < 0) return i; }
  return weights.length - 1;
}
const fmt = (ms) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");

export function seedSQL(now = Date.now()) {
  const r = rng(20261209);
  const DAY = 86400000;
  const out = [];
  const cams = [
    ["Av. Corrientes y Callao", "CENTRO"], ["Av. 9 de Julio y Belgrano", "CENTRO"], ["Av. Cabildo 2000", "NORTE"],
    ["Av. Libertador 7000", "NORTE"], ["Av. Rivadavia 9000", "OESTE"], ["Av. Gaona 3500", "OESTE"],
    ["Av. Almirante Brown 800", "SUR"], ["Av. Caseros 1500", "SUR"],
  ];
  cams.forEach((c, i) => out.push(`INSERT INTO cameras VALUES (${i + 1}, '${c[0]}', '${c[1]}');`));
  const emps = [["Ana Torres", 900], ["Bruno Díaz", 700], ["Carla Ruiz", 500], ["Diego Sosa", 400], ["Elena Paz", 300], ["Facundo Ríos", 12]];
  emps.forEach((e, i) => out.push(`INSERT INTO employees VALUES (${i + 1}, '${e[0]}', '${fmt(now - e[1] * DAY).slice(0, 10)}');`));
  const camW = [3, 1, 2, 1.5, 1, 2.5, 1, 1.2];
  const types = ["SPEEDING", "RED_LIGHT", "NO_SEATBELT", "PHONE_USE"], typeW = [35, 25, 20, 20];
  const empW = [32, 26, 20, 14, 8];
  const L = "ABCDEFGHJKLMNPRSTUVWXYZ";
  let revId = 1;
  for (let id = 1; id <= 600; id++) {
    let daysAgo = Math.pow(r(), 1.6) * 365;
    if (id === 42) daysAgo = 3.2;
    const created = now - daysAgo * DAY - Math.floor(r() * 3600000);
    const cam = pick(r, camW) + 1;
    const type = types[pick(r, typeW)];
    const plate = L[Math.floor(r() * L.length)] + L[Math.floor(r() * L.length)] + String(100 + Math.floor(r() * 900)) + L[Math.floor(r() * L.length)] + L[Math.floor(r() * L.length)];
    let reviewed = r() < (daysAgo < 2 ? 0.2 : 0.7);
    if (id === 42) reviewed = false;
    out.push(`INSERT INTO infractions VALUES (${id}, ${cam}, '${plate}', '${type}', '${reviewed ? "REVIEWED" : "PENDING"}', '${fmt(created)}', NULL);`);
    if (reviewed) {
      const emp = pick(r, empW) + 1;
      const delay = Math.min(daysAgo * DAY * 0.9, (0.05 + r() * 3) * DAY);
      const verdict = r() < 0.75 ? "VALID" : "INVALID";
      out.push(`INSERT INTO reviews VALUES (${revId++}, ${id}, ${emp}, '${verdict}', '${fmt(created + delay)}');`);
    }
  }
  return out.join("\n");
}

export const EJERCICIOS = [
  // ---------- Nivel 1 ----------
  { id: "sql-01", n: 1, titulo: "Todas las cámaras", tipo: "select",
    enunciado: "Mostrá todas las columnas de todas las cámaras.",
    pista: "SELECT * FROM nombre_tabla;",
    solucion: "SELECT * FROM cameras;" },
  { id: "sql-02", n: 1, titulo: "Filtrar con WHERE", tipo: "select",
    enunciado: "Mostrá id, plate y created_at de las infracciones de tipo 'PHONE_USE'.",
    pista: "Los textos van entre comillas simples: WHERE type = '...'",
    solucion: "SELECT id, plate, created_at FROM infractions WHERE type = 'PHONE_USE';" },
  { id: "sql-03", n: 1, titulo: "Ordenar y limitar", tipo: "select", ordenado: true,
    enunciado: "Mostrá id y created_at de las 10 infracciones pendientes ('PENDING') más viejas, de la más vieja a la más nueva.",
    pista: "WHERE ... ORDER BY created_at ASC LIMIT 10",
    solucion: "SELECT id, created_at FROM infractions WHERE status = 'PENDING' ORDER BY created_at ASC LIMIT 10;" },
  { id: "sql-04", n: 1, titulo: "Contar con GROUP BY", tipo: "select",
    enunciado: "¿Cuántas infracciones hay de cada tipo? Mostrá type y la cantidad.",
    pista: "SELECT type, COUNT(*) FROM ... GROUP BY ...",
    solucion: "SELECT type, COUNT(*) FROM infractions GROUP BY type;" },
  { id: "sql-05", n: 1, titulo: "Filtrar grupos con HAVING", tipo: "select",
    enunciado: "Cantidad de infracciones pendientes por cámara, pero solo de las cámaras con más de 25 pendientes. Mostrá camera_id y la cantidad.",
    pista: "WHERE filtra filas (status) antes de agrupar; HAVING filtra grupos: HAVING COUNT(*) > 25",
    solucion: "SELECT camera_id, COUNT(*) FROM infractions WHERE status = 'PENDING' GROUP BY camera_id HAVING COUNT(*) > 25;" },
  { id: "sql-06", n: 1, titulo: "Tu primer JOIN", tipo: "select",
    enunciado: "Mostrá el id de cada infracción de tipo 'RED_LIGHT' junto con la ubicación (location) de su cámara.",
    pista: "FROM infractions i JOIN cameras c ON c.id = i.camera_id",
    solucion: "SELECT i.id, c.location FROM infractions i JOIN cameras c ON c.id = i.camera_id WHERE i.type = 'RED_LIGHT';" },
  { id: "sql-07", n: 1, titulo: "Reviews con nombre", tipo: "select",
    enunciado: "Mostrá el id de la review, el nombre del empleado y el veredicto de todas las reviews con veredicto 'INVALID'.",
    pista: "JOIN employees e ON e.id = r.employee_id",
    solucion: "SELECT r.id, e.name, r.verdict FROM reviews r JOIN employees e ON e.id = r.employee_id WHERE r.verdict = 'INVALID';" },
  { id: "sql-08", n: 1, titulo: "Top 3 (clásico de entrevista)", tipo: "select", ordenado: true,
    enunciado: "Los 3 empleados con más reviews en los últimos 30 días: nombre y cantidad, de mayor a menor.",
    pista: "En SQLite, «hace 30 días» es datetime('now', '-30 days'). JOIN + WHERE + GROUP BY + ORDER BY ... DESC + LIMIT 3",
    solucion: "SELECT e.name, COUNT(*) AS total FROM reviews r JOIN employees e ON e.id = r.employee_id WHERE r.reviewed_at >= datetime('now', '-30 days') GROUP BY e.id, e.name ORDER BY total DESC LIMIT 3;" },
  { id: "sql-09", n: 1, titulo: "LEFT JOIN: el que no hizo nada", tipo: "select",
    enunciado: "¿Qué empleados no hicieron ninguna review? Mostrá solo su nombre.",
    pista: "employees e LEFT JOIN reviews r ON ... WHERE r.id IS NULL",
    solucion: "SELECT e.name FROM employees e LEFT JOIN reviews r ON r.employee_id = e.id WHERE r.id IS NULL;" },
  { id: "sql-10", n: 1, titulo: "Infracciones sin review", tipo: "select",
    enunciado: "¿Cuántas infracciones no tienen ninguna review? Mostrá solo el número.",
    pista: "SELECT COUNT(*) FROM infractions i LEFT JOIN reviews r ON ... WHERE ... IS NULL",
    solucion: "SELECT COUNT(*) FROM infractions i LEFT JOIN reviews r ON r.infraction_id = i.id WHERE r.id IS NULL;" },
  { id: "sql-11", n: 1, titulo: "Subconsulta con IN", tipo: "select",
    enunciado: "Mostrá id y type de las infracciones de cámaras de la zona 'CENTRO', usando una subconsulta con IN.",
    pista: "WHERE camera_id IN (SELECT id FROM cameras WHERE ...)",
    solucion: "SELECT id, type FROM infractions WHERE camera_id IN (SELECT id FROM cameras WHERE zone = 'CENTRO');" },
  { id: "sql-12", n: 1, titulo: "Infracciones vencidas", tipo: "select",
    enunciado: "Contá las infracciones que siguen pendientes y tienen más de 180 días (las que ya vencieron).",
    pista: "created_at < datetime('now', '-180 days')",
    solucion: "SELECT COUNT(*) FROM infractions WHERE status = 'PENDING' AND created_at < datetime('now', '-180 days');" },
  { id: "sql-13", n: 1, titulo: "CASE: porcentaje de válidas", tipo: "select",
    enunciado: "Por cada empleado (nombre), mostrá cuántas reviews hizo y el porcentaje de veredictos 'VALID', redondeado a 1 decimal.",
    pista: "ROUND(100.0 * SUM(CASE WHEN r.verdict = 'VALID' THEN 1 ELSE 0 END) / COUNT(*), 1)",
    solucion: "SELECT e.name, COUNT(*) AS total, ROUND(100.0 * SUM(CASE WHEN r.verdict = 'VALID' THEN 1 ELSE 0 END) / COUNT(*), 1) AS pct_valid FROM reviews r JOIN employees e ON e.id = r.employee_id GROUP BY e.id, e.name;" },
  { id: "sql-14", n: 1, titulo: "Agrupar por día", tipo: "select", ordenado: true,
    enunciado: "Cantidad de infracciones por día de la última semana (usá created_at >= datetime('now', '-7 days')). Mostrá la fecha sin hora y la cantidad, ordenado por fecha.",
    pista: "date(created_at) saca la hora. GROUP BY date(created_at) ORDER BY 1",
    solucion: "SELECT date(created_at) AS dia, COUNT(*) FROM infractions WHERE created_at >= datetime('now', '-7 days') GROUP BY dia ORDER BY dia;" },

  // ---------- Nivel 2 ----------
  { id: "sql-15", n: 2, titulo: "La cámara campeona", tipo: "select",
    enunciado: "¿Qué cámara tiene más infracciones confirmadas como 'VALID'? Mostrá su location y la cantidad (una sola fila).",
    pista: "Necesitás 3 tablas: infractions + reviews + cameras. GROUP BY + ORDER BY ... DESC LIMIT 1",
    solucion: "SELECT c.location, COUNT(*) AS total FROM reviews r JOIN infractions i ON i.id = r.infraction_id JOIN cameras c ON c.id = i.camera_id WHERE r.verdict = 'VALID' GROUP BY c.id, c.location ORDER BY total DESC LIMIT 1;" },
  { id: "sql-16", n: 2, titulo: "CTE con WITH", tipo: "select",
    enunciado: "Usando WITH, calculá cuántas reviews hizo cada empleado y mostrá solo los que están por encima del promedio: nombre y cantidad.",
    pista: "WITH por_empleado AS (SELECT employee_id, COUNT(*) AS total FROM reviews GROUP BY employee_id) SELECT ... WHERE total > (SELECT AVG(total) FROM por_empleado)",
    solucion: "WITH por_empleado AS (SELECT employee_id, COUNT(*) AS total FROM reviews GROUP BY employee_id) SELECT e.name, p.total FROM por_empleado p JOIN employees e ON e.id = p.employee_id WHERE p.total > (SELECT AVG(total) FROM por_empleado);" },
  { id: "sql-17", n: 2, titulo: "Ranking con window functions", tipo: "select",
    enunciado: "Para cada empleado que hizo reviews, mostrá nombre, cantidad de reviews y su puesto en el ranking (1 = el que más hizo), usando RANK() OVER.",
    pista: "RANK() OVER (ORDER BY COUNT(*) DESC) AS puesto, junto con GROUP BY",
    solucion: "SELECT e.name, COUNT(*) AS total, RANK() OVER (ORDER BY COUNT(*) DESC) AS puesto FROM reviews r JOIN employees e ON e.id = r.employee_id GROUP BY e.id, e.name;" },
  { id: "sql-18", n: 2, titulo: "EXPLAIN + índice", tipo: "check",
    enunciado: "1) Ejecutá: EXPLAIN QUERY PLAN SELECT * FROM infractions WHERE plate = 'AB123CD'; → fijate que dice SCAN (recorre toda la tabla).\n2) Ahora ejecutá todo junto: un CREATE INDEX sobre infractions(plate) y después el mismo EXPLAIN. Tiene que decir SEARCH ... USING INDEX.",
    pista: "CREATE INDEX idx_infractions_plate ON infractions(plate);",
    solucion: "CREATE INDEX idx_infractions_plate ON infractions(plate);\nEXPLAIN QUERY PLAN SELECT * FROM infractions WHERE plate = 'AB123CD';",
    check: "SELECT COUNT(*) FROM pragma_index_list('infractions') AS il, pragma_index_info(il.name) AS ii WHERE ii.name = 'plate';" },
  { id: "sql-19", n: 2, titulo: "Reclamo atómico (concurrencia)", tipo: "check",
    enunciado: "El empleado 3 reclama la infracción 42: cambiala a status 'IN_REVIEW' con assigned_to = 3, pero SOLO si sigue en 'PENDING'.\nDespués, en la misma ejecución, simulá que el empleado 5 intenta lo mismo con un UPDATE igual (pero assigned_to = 5): no tiene que cambiar nada.",
    pista: "La condición va en el WHERE: WHERE id = 42 AND status = 'PENDING'",
    solucion: "UPDATE infractions SET status = 'IN_REVIEW', assigned_to = 3 WHERE id = 42 AND status = 'PENDING';\nUPDATE infractions SET status = 'IN_REVIEW', assigned_to = 5 WHERE id = 42 AND status = 'PENDING';",
    check: "SELECT status, assigned_to FROM infractions WHERE id = 42;" },
  { id: "sql-20", n: 2, titulo: "Actualizar en lotes", tipo: "check",
    enunciado: "Las infracciones pendientes de más de 180 días vencieron. Marcalas como 'EXPIRED', pero en un lote: solo las 50 de id más bajo. (En un sistema real repetirías el lote hasta terminar.)",
    pista: "UPDATE infractions SET status = 'EXPIRED' WHERE id IN (SELECT id FROM infractions WHERE ... ORDER BY id LIMIT 50);",
    solucion: "UPDATE infractions SET status = 'EXPIRED' WHERE id IN (SELECT id FROM infractions WHERE status = 'PENDING' AND created_at < datetime('now', '-180 days') ORDER BY id LIMIT 50);",
    check: "SELECT COUNT(*), MIN(id), MAX(id) FROM infractions WHERE status = 'EXPIRED';" },
  { id: "sql-21", n: 2, titulo: "Transacción con ROLLBACK", tipo: "check",
    enunciado: "Dentro de una transacción (BEGIN), borrá todas las reviews del empleado 2, mirá con un SELECT COUNT(*) que quedaron 0, y deshacé todo con ROLLBACK. Al final las reviews tienen que seguir ahí.",
    pista: "BEGIN; DELETE ...; SELECT COUNT(*) ...; ROLLBACK;",
    solucion: "BEGIN;\nDELETE FROM reviews WHERE employee_id = 2;\nSELECT COUNT(*) FROM reviews WHERE employee_id = 2;\nROLLBACK;",
    check: "SELECT COUNT(*) FROM reviews WHERE employee_id = 2;" },
];
