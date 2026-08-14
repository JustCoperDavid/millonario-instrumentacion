// Genera los iconos PNG de la PWA sin dependencias externas.
// Uso: npm run icons
//
// Dibuja un icono simple (fondo azul oscuro + símbolo de instrumento ISA con "€")
// usando un PNG mínimo construido a mano vía canvas de la librería nativa... pero
// como no queremos dependencias, se genera un SVG y se convierte con sharp SI está
// disponible; si no, se deja el SVG y se avisa.

const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(OUT, { recursive: true });

function svgIcono(size, maskable = false) {
  // En modo maskable dejamos más margen de seguridad (safe zone del 80%)
  const escala = maskable ? 0.62 : 0.78;
  const r = (size * escala) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const grosor = Math.max(2, size * 0.022);
  const fuente = r * 0.85;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <radialGradient id="bg" cx="50%" cy="30%" r="80%">
      <stop offset="0%" stop-color="#12296b"/>
      <stop offset="100%" stop-color="#050b24"/>
    </radialGradient>
    <linearGradient id="oro" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ffd964"/>
      <stop offset="100%" stop-color="#c9971f"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="url(#bg)"/>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="url(#oro)" stroke-width="${grosor}"/>
  <line x1="${cx - r}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke="url(#oro)" stroke-width="${grosor * 0.6}" opacity="0.55"/>
  <text x="${cx}" y="${cy}" fill="url(#oro)" font-family="Helvetica,Arial,sans-serif" font-size="${fuente}" font-weight="bold" text-anchor="middle" dominant-baseline="central">€</text>
</svg>`;
}

const objetivos = [
  { nombre: 'icon-192.png', size: 192, maskable: false },
  { nombre: 'icon-512.png', size: 512, maskable: false },
  { nombre: 'icon-maskable-512.png', size: 512, maskable: true }
];

let sharp = null;
try {
  sharp = require('sharp');
} catch {
  sharp = null;
}

(async () => {
  for (const o of objetivos) {
    const svg = svgIcono(o.size, o.maskable);
    const svgPath = path.join(OUT, o.nombre.replace('.png', '.svg'));
    fs.writeFileSync(svgPath, svg);

    if (sharp) {
      await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, o.nombre));
      fs.unlinkSync(svgPath);
      console.log('✔ Generado', o.nombre);
    } else {
      console.log('• Generado', path.basename(svgPath), '(instala "sharp" para obtener el PNG)');
    }
  }
  if (!sharp) {
    console.log('\nPara generar los PNG: npm i -D sharp && npm run icons');
  }
})();
