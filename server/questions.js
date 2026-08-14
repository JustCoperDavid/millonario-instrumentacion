// Carga del banco de preguntas desde data/preguntas.json.
// En serverless el JSON viaja con el bundle: es de solo lectura y no necesita base de datos.
const path = require('path');
const fs = require('fs');

const dataPath = path.join(__dirname, '..', 'data', 'preguntas.json');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));

const PREGUNTAS = data.preguntas;
const ESCALERA = data.escalera_premios;
const NIVELES_SEGUROS = data.niveles_seguros || [];
const TOTAL_NIVELES = PREGUNTAS.length;

function getQuestionByLevel(nivel) {
  return PREGUNTAS.find(p => p.nivel === Number(nivel)) || null;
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
  TOTAL_NIVELES,
  getQuestionByLevel,
  sanitizeQuestion
};
