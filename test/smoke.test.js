// Pruebas de humo sin dependencias externas: node test/smoke.test.js
// Arranca la app en un puerto libre y ejercita el flujo completo del juego.

const assert = require('assert');
const app = require('../server/app');
const preguntas = require('../data/preguntas.json').preguntas;
const { encodeState, decodeState } = require('../server/session');

const correctas = Object.fromEntries(preguntas.map(p => [p.nivel, p.respuesta_correcta]));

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
    const estado = { v: 1, playerName: 'Test', level: 3, status: 'playing' };
    const decodificado = decodeState(encodeState(estado));
    assert.deepStrictEqual(decodificado, estado);
  });

  await test('un token manipulado se rechaza', () => {
    const token = encodeState({ v: 1, level: 1 });
    const [payload, firma] = token.split('.');
    const falso = Buffer.from(JSON.stringify({ v: 1, level: 15 })).toString('base64url');
    assert.strictEqual(decodeState(`${falso}.${firma}`), null);
  });

  await test('un token basura se rechaza sin lanzar excepción', () => {
    assert.strictEqual(decodeState('esto-no-es-un-token'), null);
    assert.strictEqual(decodeState(''), null);
    assert.strictEqual(decodeState(null), null);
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
  });

  await test('responder mal en nivel 1 deja premio 0€ y estado lost', async () => {
    const { data: inicio } = await post('/api/game/start', { playerName: 'Falla' });
    const mala = [0, 1, 2, 3].find(i => i !== correctas[1]);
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
      ({ data } = await post('/api/game/answer', { token: data.token, opcion: correctas[nivel] }));
      assert.strictEqual(data.ultimaRespuesta.correcto, true, `falló el nivel ${nivel}`);
    }
    assert.strictEqual(data.status, 'won');
    assert.strictEqual(data.prizeWon, '1.000.000€');
  });

  await test('fallar en nivel 7 respeta el punto seguro del nivel 5 (1.000€)', async () => {
    let { data } = await post('/api/game/start', { playerName: 'PuntoSeguro' });
    for (let nivel = 1; nivel <= 6; nivel++) {
      ({ data } = await post('/api/game/answer', { token: data.token, opcion: correctas[nivel] }));
    }
    const mala = [0, 1, 2, 3].find(i => i !== correctas[7]);
    ({ data } = await post('/api/game/answer', { token: data.token, opcion: mala }));
    assert.strictEqual(data.status, 'lost');
    assert.strictEqual(data.prizeWon, '1.000€');
  });

  await test('retirarse en nivel 4 conserva el premio del nivel 3 (300€)', async () => {
    let { data } = await post('/api/game/start', { playerName: 'Retirada' });
    for (let nivel = 1; nivel <= 3; nivel++) {
      ({ data } = await post('/api/game/answer', { token: data.token, opcion: correctas[nivel] }));
    }
    ({ data } = await post('/api/game/quit', { token: data.token }));
    assert.strictEqual(data.status, 'quit');
    assert.strictEqual(data.prizeWon, '300€');
  });

  // --- Comodines ---
  await test('50:50 elimina exactamente 2 opciones y nunca la correcta', async () => {
    const { data: inicio } = await post('/api/game/start', { playerName: 'Comodin' });
    const { data } = await post('/api/game/joker/fifty', { token: inicio.token });
    assert.strictEqual(data.eliminarOpciones.length, 2);
    assert.ok(!data.eliminarOpciones.includes(correctas[1]), 'no puede eliminar la correcta');
    assert.strictEqual(data.jokers.fifty, false, 'el comodín debe quedar gastado');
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
    const mala = [0, 1, 2, 3].find(i => i !== correctas[1]);
    const { data: fin } = await post('/api/game/answer', { token: inicio.token, opcion: mala });
    const { status } = await post('/api/game/answer', { token: fin.token, opcion: 0 });
    assert.strictEqual(status, 400);
  });

  // --- Datos ---
  await test('el banco tiene 15 preguntas bien formadas y sin duplicar nivel', async () => {
    assert.strictEqual(preguntas.length, 15);
    const niveles = new Set();
    for (const p of preguntas) {
      assert.strictEqual(p.opciones.length, 4, `nivel ${p.nivel} debe tener 4 opciones`);
      assert.ok(p.respuesta_correcta >= 0 && p.respuesta_correcta <= 3, `nivel ${p.nivel} índice fuera de rango`);
      assert.ok(p.explicacion && p.explicacion.length > 10, `nivel ${p.nivel} sin explicación`);
      assert.ok(!niveles.has(p.nivel), `nivel ${p.nivel} duplicado`);
      niveles.add(p.nivel);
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
