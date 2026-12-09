// Mapa de niveles, rutina diaria, proyecto de fin de semana y recursos externos.

export const NIVELES = [
  { n: 1, nombre: "Primeros pasos en el equipo", semanas: "Semanas 1–4",
    en: "Inglés de Slack y standups, pedir aclaraciones, errores típicos",
    tech: "SQL básico (JOIN, GROUP BY, HAVING), HTTP/REST, Java core" },
  { n: 2, nombre: "Explicar y optimizar", semanas: "Semanas 5–8",
    en: "Reuniones, explicar tu trabajo, tu historia STAR",
    tech: "Rendimiento SQL (índices, EXPLAIN, transacciones), Spring por dentro, JPA" },
  { n: 3, nombre: "Concurrencia y asincronía", semanas: "Semanas 9–12",
    en: "Opinar, estar en desacuerdo, proponer alternativas",
    tech: "Race conditions, locking, colas de mensajes, cache, Redis" },
  { n: 4, nombre: "Entrevistas behavioral", semanas: "Semanas 13–16",
    en: "Contar tu experiencia con STAR, preguntas típicas de RR. HH.",
    tech: "Docker, CI/CD, Git con PRs, seguridad (SQLi, JWT, contraseñas)" },
  { n: 5, nombre: "Entrevistas técnicas", semanas: "Semanas 17–20",
    en: "Pensar en voz alta, explicar trade-offs",
    tech: "Cloud (AWS), escalabilidad, system design básico, microservicios" },
  { n: 6, nombre: "Simulacros y búsqueda", semanas: "Semanas 21–24",
    en: "Entrevistas completas, negociación salarial",
    tech: "Repaso general, portfolio terminado, CV y LinkedIn en inglés" },
];

// Rutina por tipo de día. href = a dónde lleva el botón.
export const RUTINA = {
  semana: [
    { id: "ida", titulo: "🚆 Viaje de ida · 2 h", nota: "Energía alta: lo más exigente va acá.", items: [
      { id: "ida-mezcla", txt: "🎧 Mezcla del día", min: 30, href: "#/audio?p=mezcla" },
      { id: "ida-tarjetas", txt: "👆 Tarjetas (repaso del día)", min: 20, href: "#/practicar" },
      { id: "ida-dialogos", txt: "🎧 Diálogos (listening)", min: 20, href: "#/audio?p=dialogos" },
      { id: "ida-libre", txt: "🎙️ Podcast en inglés, sin presión", min: 50, href: "#/mas/recursos" },
    ] },
    { id: "vuelta", titulo: "🏠 Viaje de vuelta · 2 h", nota: "Cansado: más audio, menos pantalla.", items: [
      { id: "vuelta-conceptos", txt: "🎧 Conceptos backend (ES → EN)", min: 30, href: "#/audio?p=conceptos" },
      { id: "vuelta-quiz", txt: "👆 Quiz rápido", min: 10, href: "#/quiz" },
      { id: "vuelta-frases", txt: "🎧 Frases de trabajo (murmurá en voz baja)", min: 20, href: "#/audio?p=frases" },
      { id: "vuelta-libre", txt: "🎵 Descanso o podcast libre", min: 60, href: "#/mas/recursos" },
    ] },
    { id: "casa", titulo: "💻 En casa · 1 h", nota: "Lo que necesita teclado y voz.", items: [
      { id: "casa-sql", txt: "🧪 Laboratorio SQL", min: 35, href: "#/sql" },
      { id: "casa-speaking", txt: "🗣️ Speaking (en voz alta)", min: 25, href: "#/speaking" },
    ] },
  ],
  sabado: [
    { id: "sab", titulo: "🛠️ Sábado · Proyecto portfolio", nota: "Lo que más pesa en tu CV.", items: [
      { id: "sab-proyecto", txt: "🛠️ Proyecto portfolio (la tarea de la semana)", min: 180, href: "#/mas/proyecto" },
      { id: "sab-jefe", txt: "👑 Desafiar al jefe del nivel (si estás listo)", min: 15, href: "#/jefe" },
    ] },
  ],
  domingo: [
    { id: "dom", titulo: "☀️ Domingo · Cerrar la semana", nota: "Más liviano. Descansar también es parte del plan.", items: [
      { id: "dom-proyecto", txt: "🛠️ Proyecto portfolio (terminar y hacer push)", min: 120, href: "#/mas/proyecto" },
      { id: "dom-speaking", txt: "🗣️ Simulacro: 3 prompts de speaking seguidos", min: 20, href: "#/speaking" },
      { id: "dom-tarjetas", txt: "👆 Repaso de tarjetas", min: 15, href: "#/practicar" },
    ] },
  ],
};

// Proyecto portfolio: una semana = una entrega. Todo en inglés (código, commits, README).
export const PROYECTO = {
  nombre: "Infraction Review API",
  idea: "Una API backend «bien hecha» de un sistema de revisión de infracciones: cámaras, infracciones y revisores. Cada semana suma una práctica profesional y te da una historia real para contar en las entrevistas.",
  semanas: [
    { id: "p01", titulo: "Setup profesional", tareas: ["Proyecto Spring Boot 3 + Java 21 con Spring Initializr (Web, JPA, Validation, Flyway, PostgreSQL)", "PostgreSQL con Docker Compose", "Migración Flyway con las tablas cameras, infractions y reviews", "Repo en GitHub con un README en inglés (qué es y cómo correrlo)"], aprendes: "Docker Compose, migraciones de base", frase: "I set up the project with Flyway migrations, so the database schema is versioned like the code." },
    { id: "p02", titulo: "Endpoints REST bien diseñados", tareas: ["GET /infractions?status=&page=&size= con paginación", "GET /infractions/{id} → 404 si no existe", "POST /infractions/{id}/reviews → 201", "DTOs (records) + @Valid + @RestControllerAdvice con errores uniformes"], aprendes: "Diseño REST, status codes, DTOs", frase: "I used DTOs and a global exception handler, so every error has the same format." },
    { id: "p03", titulo: "JPA sin sorpresas", tareas: ["Relaciones LAZY entre entidades", "Activar el log de SQL y encontrar un N+1", "Arreglarlo con JOIN FETCH o @EntityGraph", "Script para cargar datos de prueba (10.000 filas)"], aprendes: "N+1, LAZY/EAGER, Hibernate por dentro", frase: "I found an N plus one problem in the logs and fixed it with a fetch join." },
    { id: "p04", titulo: "Tests + CI", tareas: ["Tests unitarios del service con JUnit 5 + Mockito", "Tests de integración con Testcontainers (Postgres real)", "GitHub Actions: build + tests en cada push", "Badge de CI en el README"], aprendes: "Testing real, CI", frase: "Every push runs unit and integration tests in GitHub Actions, using Testcontainers." },
    { id: "p05", titulo: "Concurrencia: nadie revisa dos veces", tareas: ["POST /infractions/{id}/claim con UPDATE atómico o @Version", "Devolver 409 si otro la tomó", "Test que dispara 10 hilos a la vez y verifica que gana uno solo", "Constraint UNIQUE en reviews(infraction_id)"], aprendes: "Race conditions, optimistic locking", frase: "I prevented double reviews with optimistic locking, and I wrote a test with ten concurrent threads." },
    { id: "p06", titulo: "Seguridad", tareas: ["Spring Security + login que devuelve un JWT", "Roles REVIEWER y ADMIN (403 si no corresponde)", "Contraseñas con BCrypt", "El id del revisor sale del token, nunca del body"], aprendes: "Autenticación, autorización, JWT", frase: "The reviewer id comes from the JWT, so nobody can submit a review on behalf of someone else." },
    { id: "p07", titulo: "Asincronía con una cola", tareas: ["POST /videos → guarda el archivo y responde 202 con un id", "RabbitMQ en Docker Compose", "Un consumer (worker) que «procesa» el video (simulá 5 s)", "GET /videos/{id} para consultar el estado"], aprendes: "Patrón 202 + cola, workers", frase: "Uploads return two oh two right away, and workers process the videos from a RabbitMQ queue." },
    { id: "p08", titulo: "Rendimiento medible", tareas: ["Cargar 1 millón de infracciones", "Medir una query lenta con EXPLAIN ANALYZE", "Agregar el índice correcto y volver a medir", "Anotar el antes y el después en el README (ej.: 2,3 s → 15 ms)"], aprendes: "Índices, EXPLAIN, optimización", frase: "I reduced a query from two seconds to fifteen milliseconds with a composite index." },
    { id: "p09", titulo: "Cache y métricas", tareas: ["Endpoint de estadísticas cacheado en Redis con TTL", "Spring Boot Actuator + métricas", "Invalidar el cache cuando entra una review nueva"], aprendes: "Cache, Redis, observabilidad", frase: "I cached the stats endpoint in Redis, and invalidated it when a new review comes in." },
    { id: "p10", titulo: "Deploy en la nube", tareas: ["Dockerfile multi-stage", "Deploy en un proveedor con capa gratuita (AWS, Render, Fly.io o Railway)", "Postgres administrado", "Variables de entorno y secretos fuera del código"], aprendes: "Docker, cloud, configuración", frase: "The API runs in a Docker container in the cloud, with a managed Postgres database." },
    { id: "p11", titulo: "Documentación y PRs", tareas: ["OpenAPI/Swagger UI", "Diagrama de arquitectura en el README", "De acá en más: cada cambio por branch → PR → CI → merge", "README pulido en inglés"], aprendes: "Comunicación técnica escrita, flujo con PRs", frase: "The README explains the architecture and the main trade-offs I made." },
    { id: "p12", titulo: "Demo en video (en inglés)", tareas: ["Guion de 3 minutos: problema → arquitectura → decisiones → resultados", "Grabarlo (pantalla + voz)", "Subirlo y linkearlo en el README y en LinkedIn"], aprendes: "Speaking técnico, portfolio", frase: "In this video, I'll walk you through the architecture and the main decisions." },
  ],
};

export const RECURSOS = [
  { nombre: "6 Minute English (BBC Learning English)", tipo: "Inglés general", nivel: "Fácil", por: "Episodios cortos, claros y con vocabulario explicado. Ideal para arrancar el viaje." },
  { nombre: "The Backend Engineering Show (Hussein Nasser)", tipo: "Backend", nivel: "Medio", por: "Bases de datos, proxies, colas, concurrencia: justo tus temas. Habla claro y pausado." },
  { nombre: "Inside Java (Oracle)", tipo: "Java", nivel: "Medio", por: "Novedades de Java contadas por la gente que lo hace." },
  { nombre: "Software Engineering Daily", tipo: "Ingeniería", nivel: "Medio-alto", por: "Entrevistas a ingenieros de empresas reales sobre arquitectura y herramientas." },
  { nombre: "The Changelog", tipo: "Industria del software", nivel: "Alto", por: "Conversación natural y rápida, como la de un equipo real. Para cuando el resto te resulte fácil." },
];

export const CONSEJOS_LISTENING = [
  "Escuchá temas que ya conocés: así el único esfuerzo es el idioma.",
  "Si te perdés, no vuelvas atrás cada vez. Seguí: el objetivo es que se vuelva automático.",
  "Probá a 0,9× y después a 1×. A 1,25× cuando un podcast te resulte fácil.",
  "Bajá los episodios con Wi-Fi para escucharlos sin señal.",
];
