// La mascota: un patito de goma con auriculares (por el «rubber duck debugging»).
// estado: "normal" | "feliz" | "triste" | "piensa"
export function pato(estado = "normal", clase = "") {
  const ojos = {
    normal: `<circle cx="112" cy="78" r="9" fill="#1e1b3a"/><circle cx="115" cy="75" r="3" fill="#fff"/>`,
    feliz: `<path d="M102 80 q10 -14 20 0" stroke="#1e1b3a" stroke-width="7" fill="none" stroke-linecap="round"/>`,
    triste: `<circle cx="112" cy="82" r="8" fill="#1e1b3a"/><circle cx="115" cy="79" r="2.6" fill="#fff"/><path d="M100 64 l22 6" stroke="#1e1b3a" stroke-width="6" stroke-linecap="round"/>`,
    piensa: `<circle cx="116" cy="74" r="9" fill="#1e1b3a"/><circle cx="119" cy="71" r="3" fill="#fff"/>`,
  }[estado] || "";
  const pico = estado === "triste"
    ? `<path d="M128 96 q22 2 30 10 q-14 8 -30 2 z" fill="#fb923c"/>`
    : `<path d="M128 90 q26 -4 34 6 q-8 6 -34 4 z" fill="#fb923c"/><path d="M128 100 q20 2 28 0 q-10 10 -28 6 z" fill="#ea580c"/>`;
  return `<svg class="pato pato-${estado} ${clase}" viewBox="0 0 200 200" aria-hidden="true">
    <ellipse cx="100" cy="186" rx="62" ry="9" fill="rgba(0,0,0,.25)"/>
    <g class="pato-cuerpo">
      <path d="M38 132 q-10 -40 34 -44 q38 -2 58 10 q26 -12 34 4 q12 34 -18 60 q-24 20 -64 16 q-38 -4 -44 -46 z" fill="#fcd34d"/>
      <path d="M60 132 q30 22 66 0 q-10 30 -40 30 q-22 -2 -26 -30 z" fill="#fbbf24"/>
      <path d="M50 118 q-26 -8 -30 8 q14 8 34 4 z" fill="#fbbf24"/>
      <circle cx="104" cy="82" r="40" fill="#fcd34d"/>
      <circle cx="96" cy="96" r="9" fill="#fda4af" opacity=".55"/>
      ${ojos}
      ${pico}
      <path d="M64 70 q36 -50 82 0" stroke="#4c1d95" stroke-width="9" fill="none" stroke-linecap="round"/>
      <rect x="54" y="66" width="20" height="30" rx="9" fill="#7c3aed"/>
      <rect x="136" y="66" width="20" height="30" rx="9" fill="#7c3aed"/>
    </g>
  </svg>`;
}
