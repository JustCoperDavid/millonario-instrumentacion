// Sorteo de la pregunta de cada nivel y barajado de sus opciones.
//
// Problema que resuelve: si cada nivel tuviera siempre la misma pregunta y las
// opciones salieran siempre en el mismo orden, bastaría jugar dos veces (o mirar
// data/preguntas.json en el repositorio público) para memorizar la partida entera.
//
// Cómo se resuelve sin romper la arquitectura sin base de datos: la partida lleva
// en su token una semilla aleatoria, y de ella se derivan, con HMAC y la clave
// GAME_SECRET, tanto la pregunta como el orden de las opciones. Ver session.js.
//
// Consecuencias importantes:
//  - Es DETERMINISTA: misma semilla y mismo nivel dan siempre el mismo resultado,
//    así que el 50:50, el público y el experto coinciden con lo que ve el jugador
//    aunque cada comodín sea una petición distinta.
//  - Es IMPREDECIBLE para el cliente: sin GAME_SECRET no se puede reproducir la
//    derivación, de modo que leer el propio token no revela nada.
//  - No engorda el token: la semilla ocupa 12 caracteres, decida lo que decida.

const { candidatasDeNivel } = require('./questions');
const { derivar } = require('./session');

// Las 24 permutaciones posibles de 4 elementos, generadas siempre en el mismo orden.
const PERMUTACIONES = (function generar(elementos) {
  if (elementos.length <= 1) return [elementos];
  const salida = [];
  elementos.forEach((elem, i) => {
    const resto = [...elementos.slice(0, i), ...elementos.slice(i + 1)];
    for (const perm of generar(resto)) salida.push([elem, ...perm]);
  });
  return salida;
})([0, 1, 2, 3]);

/**
 * Devuelve la pregunta que le toca a esta partida en este nivel, ya con las
 * opciones barajadas y `respuesta_correcta` reapuntada a su nueva posición.
 *
 * Al devolver el índice ya recolocado, todo lo que hay aguas abajo (comprobar la
 * respuesta, el 50:50, el público, el experto) sigue trabajando con la posición
 * que realmente ve el jugador, sin tener que saber nada del barajado.
 *
 * Devuelve null si el nivel no existe en el banco.
 */
function preguntaDeNivel(seed, nivel) {
  const candidatas = candidatasDeNivel(nivel);
  if (!candidatas.length) return null;

  const bytes = derivar(`${seed}:${nivel}`);
  const original = candidatas[bytes.readUInt32BE(0) % candidatas.length];
  // orden[posiciónQueVeElJugador] = índice original de esa opción
  const orden = PERMUTACIONES[bytes.readUInt32BE(4) % PERMUTACIONES.length];

  return {
    ...original,
    opciones: orden.map(i => original.opciones[i]),
    respuesta_correcta: orden.indexOf(original.respuesta_correcta)
  };
}

module.exports = { preguntaDeNivel, PERMUTACIONES };
