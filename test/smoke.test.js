// Pruebas de humo sin dependencias externas: node test/smoke.test.js
// Arranca la app en un puerto libre y ejercita el flujo completo del juego.

const assert = require('assert');
const app = require('../server/app');
const banco = require('../data/preguntas.json');
const { encodeState, decodeState } = require('../server/session');
const { preguntaDeNivel, PERMUTACIONES } = require('../server/seleccion');
const { NIVELES, candidatasDeNivel } = require('../server/questions');

const preguntas = banco.preguntas;

// Ya no hay una respuesta fija por nivel: cada partida sortea su pregunta y baraja
// las opciones a partir de la semilla del token. Para responder correctamente en las
// pruebas hay que derivarla igual que hace el servidor.
function estadoDe(token) {
  const estado = decodeState(token);
  assert.ok(estado, 'el token debería ser válido');
  return estado;
}

function correctaDe(token, nivel) {
  return preguntaDeNivel(estadoDe(token).seed, nivel).respuesta_correcta;
}

function malaDe(token, nivel) {
  const correcta = correctaDe(token, nivel);
  return [0, 1, 2, 3].find(i => i !== correcta);
}

let base;
let fallos = 0;

function ok(nombre) { console.log(`  ✔ ${nombre}`); }
function ko(nombre, err) { fallos++; console.error(`  ✘ ${nombre}\n     ${err.message}`); }

async function test(nombre, fn) {
  try { await fn(); ok(nombre); } catch (err) { ko(nombre, err); }
}

async function post(path, body) {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

(async () => {
  const server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  console.log(`\nEjecutando pruebas contra ${base}\n`);

  // --- Sesión firmada ---
  await test('el token firmado se codifica y decodifica sin perder datos', () => {
    const estado = { v: 2, playerName: 'Test', level: 3, status: 'playing', seed: 'abc123' };
    const decodificado = decodeState(encodeState(estado));
    assert.deepStrictEqual(decodificado, estado);
  });

  await test('un token manipulado se rechaza', () => {
    const token = encodeState({ v: 2, level: 1 });
    const [, firma] = token.split('.');
    const falso = Buffer.from(JSON.stringify({ v: 2, level: 15 })).toString('base64url');
    assert.strictEqual(decodeState(`${falso}.${firma}`), null);
  });

  await test('un token basura se rechaza sin lanzar excepción', () => {
    assert.strictEqual(decodeState('esto-no-es-un-token'), null);
    assert.strictEqual(decodeState(''), null);
    assert.strictEqual(decodeState(null), null);
  });

  await test('cada partida nueva recibe una semilla distinta', async () => {
    const semillas = new Set();
    for (let i = 0; i < 20; i++) {
      const { data } = await post('/api/game/start', { playerName: 'Semilla' });
      semillas.add(estadoDe(data.token).seed);
    }
    assert.ok(semillas.size >= 19, `esperaba semillas casi todas distintas, hubo ${semillas.size}/20`);
  });

  // --- Flujo de juego ---
  await test('iniciar partida devuelve nivel 1 y no filtra la respuesta correcta', async () => {
    const { data } = await post('/api/game/start', { playerName: 'David' });
    assert.strictEqual(data.currentLevel, 1);
    assert.strictEqual(data.status, 'playing');
    assert.ok(data.token, 'debe devolver token');
    assert.strictEqual(data.question.opciones.length, 4);
    assert.strictEqual(data.question.respuesta_correcta, undefined,
      'la respuesta correcta NO debe viajar al cliente');
    assert.strictEqual(data.question.explicacion, undefined,
      'la explicación delata la respuesta y tampoco debe viajar antes de responder');
  });

  await test('el token no contiene ni el enunciado ni la respuesta correcta', async () => {
    const { data } = await post('/api/game/start', { playerName: 'Token' });
    const crudo = JSON.stringify(estadoDe(data.token));
    assert.ok(!crudo.includes('respuesta_correcta'), 'el token no debe llevar la respuesta');
    assert.ok(!crudo.includes(data.question.pregunta), 'el token no debe llevar el enunciado');
  });

  await test('responder mal en nivel 1 deja premio 0€ y estado lost', async () => {
    const { data: inicio } = await post('/api/game/start', { playerName: 'Falla' });
    const mala = malaDe(inicio.token, 1);
    const { data } = await post('/api/game/answer', { token: inicio.token, opcion: mala });
    assert.strictEqual(data.status, 'lost');
    assert.strictEqual(data.prizeWon, '0€');
    assert.strictEqual(data.ultimaRespuesta.correcto, false);
    assert.ok(data.ultimaRespuesta.explicacion, 'debe incluir explicación didáctica');
  });

  await test('partida completa ganada llega a 1.000.000€', async () => {
    let { data } = await post('/api/game/start', { playerName: 'Ganador' });
    for (let nivel = 1; nivel <= 15; nivel++) {
      assert.strictEqual(data.currentLevel, nivel, `esperaba estar en nivel ${nivel}`);
      const correcta = correctaDe(data.token, nivel);
      ({ data } = await post('/api/game/answer', { token: data.token, opcion: correcta }));
      assert.strictEqual(data.ultimaRespuesta.correcto, true, `falló el nivel ${nivel}`);
    }
    assert.strictEqual(data.status, 'won');
    assert.strictEqual(data.prizeWon, '1.000.000€');
  });

  await test('fallar en nivel 7 respeta el punto seguro del nivel 5 (1.000€)', async () => {
    let { data } = await post('/api/game/start', { playerName: 'PuntoSeguro' });
    for (let nivel = 1; nivel <= 6; nivel++) {
      ({ data } = await post('/api/game/answer', { token: data.token, opcion: correctaDe(data.token, nivel) }));
    }
    const mala = malaDe(data.token, 7);
    ({ data } = await post('/api/game/answer', { token: data.token, opcion: mala }));
    assert.strictEqual(data.status, 'lost');
    assert.strictEqual(data.prizeWon, '1.000€');
  });

  await test('retirarse en nivel 4 conserva el premio del nivel 3 (300€)', async () => {
    let { data } = await post('/api/game/start', { playerName: 'Retirada' });
    for (let nivel = 1; nivel <= 3; nivel++) {
      ({ data } = await post('/api/game/answer', { token: data.token, opcion: correctaDe(data.token, nivel) }));
    }
    ({ data } = await post('/api/game/quit', { token: data.token }));
    assert.strictEqual(data.status, 'quit');
    assert.strictEqual(data.prizeWon, '300€');
  });

  // --- Sorteo de pregunta y barajado de opciones ---
  await test('la respuesta correcta NO cae siempre en la misma posición', async () => {
    const posiciones = new Set();
    for (let i = 0; i < 40; i++) {
      const { data } = await post('/api/game/start', { playerName: 'Baraja' });
      posiciones.add(correctaDe(data.token, 1));
    }
    assert.ok(posiciones.size >= 3,
      `la correcta solo apareció en ${posiciones.size} posiciones distintas de 4 en 40 partidas`);
  });

  await test('dos partidas distintas no reciben siempre la misma pregunta en un nivel', async () => {
    const enunciados = new Set();
    for (let i = 0; i < 40; i++) {
      const { data } = await post('/api/game/start', { playerName: 'Sorteo' });
      enunciados.add(data.question.pregunta);
    }
    assert.ok(enunciados.size >= 3,
      `solo salieron ${enunciados.size} preguntas distintas de nivel 1 en 40 partidas`);
  });

  await test('dentro de una misma partida la pregunta y el orden no cambian', async () => {
    const { data: inicio } = await post('/api/game/start', { playerName: 'Estable' });
    const { data: a } = await post('/api/game/state', { token: inicio.token });
    const { data: b } = await post('/api/game/state', { token: a.token });
    assert.strictEqual(a.question.pregunta, inicio.question.pregunta);
    assert.deepStrictEqual(a.question.opciones, inicio.question.opciones);
    assert.deepStrictEqual(b.question.opciones, inicio.question.opciones,
      'el orden debe sobrevivir a varias peticiones, o el 50:50 señalaría opciones equivocadas');
  });

  await test('el barajado conserva las 4 opciones originales sin perder ni duplicar', () => {
    for (let i = 0; i < 200; i++) {
      const nivel = NIVELES[i % NIVELES.length];
      const barajada = preguntaDeNivel(`semilla-${i}`, nivel);
      const original = candidatasDeNivel(nivel).find(q => q.pregunta === barajada.pregunta);
      assert.ok(original, 'la pregunta barajada debe existir en el banco');
      assert.deepStrictEqual([...barajada.opciones].sort(), [...original.opciones].sort());
      assert.strictEqual(
        barajada.opciones[barajada.respuesta_correcta],
        original.opciones[original.respuesta_correcta],
        'tras barajar, el índice correcto debe seguir apuntando al mismo texto'
      );
    }
  });

  await test('el sorteo reparte entre todas las preguntas candidatas de un nivel', () => {
    const vistas = new Set();
    for (let i = 0; i < 400; i++) {
      vistas.add(preguntaDeNivel(`reparto-${i}`, 1).pregunta);
    }
    assert.strictEqual(vistas.size, candidatasDeNivel(1).length,
      'en 400 sorteos deberían haber salido todas las candidatas del nivel 1');
  });

  await test('hay 24 permutaciones y todas son válidas', () => {
    assert.strictEqual(PERMUTACIONES.length, 24);
    const unicas = new Set(PERMUTACIONES.map(p => p.join('')));
    assert.strictEqual(unicas.size, 24, 'no puede haber permutaciones repetidas');
    for (const p of PERMUTACIONES) {
      assert.deepStrictEqual([...p].sort(), [0, 1, 2, 3]);
    }
  });

  // --- Comodines ---
  await test('50:50 elimina exactamente 2 opciones y nunca la correcta', async () => {
    for (let i = 0; i < 10; i++) {
      const { data: inicio } = await post('/api/game/start', { playerName: 'Comodin' });
      const { data } = await post('/api/game/joker/fifty', { token: inicio.token });
      assert.strictEqual(data.eliminarOpciones.length, 2);
      assert.ok(!data.eliminarOpciones.includes(correctaDe(inicio.token, 1)),
        'no puede eliminar la correcta');
      assert.strictEqual(data.jokers.fifty, false, 'el comodín debe quedar gastado');
    }
  });

  await test('tras usar el 50:50 la respuesta correcta sigue siendo válida', async () => {
    const { data: inicio } = await post('/api/game/start', { playerName: 'Coherencia' });
    const { data: tras5050 } = await post('/api/game/joker/fifty', { token: inicio.token });
    const correcta = correctaDe(tras5050.token, 1);
    assert.ok(!tras5050.eliminarOpciones.includes(correcta));
    const { data } = await post('/api/game/answer', { token: tras5050.token, opcion: correcta });
    assert.strictEqual(data.ultimaRespuesta.correcto, true,
      'el barajado debe ser el mismo antes y después del comodín');
  });

  await test('un comodín no se puede usar dos veces', async () => {
    const { data: inicio } = await post('/api/game/start', { playerName: 'Doble' });
    const { data: primera } = await post('/api/game/joker/fifty', { token: inicio.token });
    const { status } = await post('/api/game/joker/fifty', { token: primera.token });
    assert.strictEqual(status, 400);
  });

  await test('el público devuelve porcentajes que suman 100', async () => {
    const { data: inicio } = await post('/api/game/start', { playerName: 'Publico' });
    const { data } = await post('/api/game/joker/public', { token: inicio.token });
    assert.strictEqual(data.porcentajes.length, 4);
    assert.strictEqual(data.porcentajes.reduce((a, b) => a + b, 0), 100);
  });

  await test('la llamada al experto sugiere una opción válida', async () => {
    const { data: inicio } = await post('/api/game/start', { playerName: 'Telefono' });
    const { data } = await post('/api/game/joker/phone', { token: inicio.token });
    assert.ok(data.sugerencia >= 0 && data.sugerencia <= 3);
    assert.ok(data.confianza > 0 && data.confianza <= 100);
    assert.ok(typeof data.mensaje === 'string' && data.mensaje.length > 0);
  });

  // --- Validaciones ---
  await test('las peticiones sin token válido se rechazan con 400', async () => {
    const { status } = await post('/api/game/answer', { token: 'falso', opcion: 0 });
    assert.strictEqual(status, 400);
  });

  await test('no se puede seguir jugando una partida terminada', async () => {
    const { data: inicio } = await post('/api/game/start', { playerName: 'Terminada' });
    const { data: fin } = await post('/api/game/answer', { token: inicio.token, opcion: malaDe(inicio.token, 1) });
    const { status } = await post('/api/game/answer', { token: fin.token, opcion: 0 });
    assert.strictEqual(status, 400);
  });

  // --- Datos ---
  await test('el banco cubre los 15 niveles con varias preguntas por nivel', () => {
    assert.strictEqual(NIVELES.length, 15, 'deben existir 15 niveles jugables');
    assert.deepStrictEqual(NIVELES, Array.from({ length: 15 }, (_, i) => i + 1),
      'los niveles deben ser del 1 al 15 sin huecos');
    assert.ok(preguntas.length >= 100, `el banco debería superar las 100 preguntas, tiene ${preguntas.length}`);
    for (const nivel of NIVELES) {
      assert.ok(candidatasDeNivel(nivel).length >= 2,
        `el nivel ${nivel} necesita al menos 2 preguntas para que el sorteo tenga sentido`);
    }
  });

  await test('todas las preguntas del banco están bien formadas', () => {
    const enunciados = new Set();
    for (const p of preguntas) {
      const id = `nivel ${p.nivel} «${String(p.pregunta).slice(0, 40)}...»`;
      assert.strictEqual(p.opciones.length, 4, `${id} debe tener 4 opciones`);
      assert.strictEqual(new Set(p.opciones).size, 4, `${id} tiene opciones repetidas`);
      assert.ok(p.respuesta_correcta >= 0 && p.respuesta_correcta <= 3, `${id} índice fuera de rango`);
      assert.ok(p.explicacion && p.explicacion.length > 10, `${id} sin explicación`);
      assert.ok(p.categoria && p.dificultad, `${id} sin categoría o dificultad`);
      assert.ok(!enunciados.has(p.pregunta), `${id} está duplicada en el banco`);
      enunciados.add(p.pregunta);
    }
  });

  await test('el ranking responde con la forma esperada', async () => {
    const res = await fetch(`${base}/api/ranking`);
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(data.ranking));
    assert.strictEqual(typeof data.global, 'boolean');
  });

  server.close();

  console.log(fallos === 0
    ? '\n✅ Todas las pruebas pasaron\n'
    : `\n❌ ${fallos} prueba(s) fallaron\n`);
  process.exit(fallos === 0 ? 0 : 1);
})();
