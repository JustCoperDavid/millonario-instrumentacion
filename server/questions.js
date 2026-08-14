// Carga del banco de preguntas desde data/preguntas.json.
// En serverless el JSON viaja con el bundle: es de solo lectura y no necesita base de datos.
//
// Cada nivel tiene VARIAS preguntas candidatas. Cuál sale en cada partida no se
// decide aquí, sino en seleccion.js, que la sortea a partir de la semilla del jugador.
const path = require('path');
const fs = require('fs');

const dataPath = path.join(__dirname, '..', 'data', 'preguntas.json');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));

const PREGUNTAS = data.preguntas;
const ESCALERA = data.escalera_premios;
const NIVELES_SEGUROS = data.niveles_seguros || [];

// Índice nivel -> preguntas candidatas de ese nivel.
const POR_NIVEL = new Map();
for (const p of PREGUNTAS) {
  const nivel = Number(p.nivel);
  if (!POR_NIVEL.has(nivel)) POR_NIVEL.set(nivel, []);
  POR_NIVEL.get(nivel).push(p);
}

// Los niveles jugables son los que tienen al menos una pregunta, en orden.
const NIVELES = [...POR_NIVEL.keys()].sort((a, b) => a - b);
const TOTAL_NIVELES = NIVELES.length;

/** Preguntas candidatas de un nivel. Devuelve [] si el nivel no existe. */
function candidatasDeNivel(nivel) {
  return POR_NIVEL.get(Number(nivel)) || [];
}

// Versión sin la respuesta correcta, para enviar al cliente sin filtrar la solución.
function sanitizeQuestion(q) {
  if (!q) return null;
  return {
    nivel: q.nivel,
    categoria: q.categoria,
    dificultad: q.dificultad,
    pregunta: q.pregunta,
    opciones: q.opciones,
    punto_seguro: !!q.punto_seguro
  };
}

module.exports = {
  PREGUNTAS,
  ESCALERA,
  NIVELES_SEGUROS,
  NIVELES,
  TOTAL_NIVELES,
  candidatasDeNivel,
  sanitizeQuestion
};
