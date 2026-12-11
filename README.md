# Inglés + Backend

App web instalable (PWA) para aprender **inglés de trabajo** y **backend** desde el celular, pensada para usarla:

- **en el viaje** (parado, con auriculares y una mano): programas de audio manos libres, lecciones cortas y quiz;
- **en casa** (1 h): laboratorio SQL real y speaking con medición de palabras por minuto;
- **los fines de semana**: un proyecto portfolio guiado, semana a semana.

Todo funciona **sin internet** una vez instalada, salvo la transcripción del speaking. El progreso se guarda en el celular.

## Qué tiene

| Sección | Para qué |
|---|---|
| **Camino** | Lecciones cortas tipo juego (opción múltiple, escuchar, armar frases, unir pares), racha, combos y meta diaria de XP |
| **Audio** | Programas que se escuchan solos: frases de trabajo con shadowing, errores típicos, conceptos backend (ES → EN) y diálogos con preguntas. Modo **pantalla negra** para el bolsillo |
| **Practicar** | Repaso inteligente con repetición espaciada, mazos, quiz, diálogos, speaking y el **jefe** de cada nivel |
| **SQL** | SQLite real en el navegador (sql.js) con una base de cámaras, infracciones y reviews. 21 ejercicios con corrección automática y un sandbox |
| **Más** | Mapa de 6 niveles, rutina sugerida, proyecto de fin de semana, progreso, podcasts, ajustes y backup |

## Instalarla en Android

1. Abrí `https://agustinjulian.github.io/app_ingles_perfiltecnico/` en **Chrome**.
2. Menú ⋮ → **Agregar a la pantalla principal** (o **Instalar app**).
3. Para que la voz funcione sin señal: Ajustes de Android → Sistema → Idiomas → Salida de texto a voz → Google → Instalar datos de voz → *English (United States)*.

## Publicarla (GitHub Pages)

Settings → Pages → *Build and deployment* → Source: **Deploy from a branch** → Branch: `main` / `(root)` → Save. En uno o dos minutos queda en la URL de arriba.

## Desarrollo

No hay build: HTML, CSS y JavaScript (módulos ES) directo.

```bash
python3 -m http.server 8000   # y abrir http://localhost:8000
```

- Contenido: `js/data/*.js` (frases, errores, conceptos, quiz, diálogos, speaking, SQL y plan).
- Si cambiás archivos, subí `VERSION` en `sw.js` para que el celular baje la versión nueva.
- Si agregás un archivo, sumalo también a la lista `ARCHIVOS` de `sw.js`.

`vendor/` incluye [sql.js](https://github.com/sql-js/sql.js) 1.17.0 (licencia MIT).
Los íconos son de [Phosphor Icons](https://phosphoricons.com) (MIT) y la tipografía es [Nunito](https://fonts.google.com/specimen/Nunito) (SIL Open Font License, en `vendor/fonts/`).
