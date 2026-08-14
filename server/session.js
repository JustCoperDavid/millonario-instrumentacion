// Sesión de partida sin base de datos, mediante token firmado (HMAC-SHA256).
//
// ¿Por qué? Vercel ejecuta funciones serverless efímeras: no hay disco persistente
// ni memoria compartida entre invocaciones, así que no se puede guardar el estado
// de la partida en el servidor sin una BD externa.
//
// Solución: el estado viaja en el cliente dentro de un token firmado. El cliente
// puede LEERLO pero no puede MODIFICARLO sin invalidar la firma, y la respuesta
// correcta nunca sale del servidor. Así el juego funciona en Vercel con cero
// configuración y sin servicios externos.

const crypto = require('crypto');

const SECRET = process.env.GAME_SECRET || 'dev-secret-cambiar-en-produccion';

if (!process.env.GAME_SECRET && process.env.NODE_ENV === 'production') {
  console.warn(
    '⚠️  GAME_SECRET no está definida. Define esta variable de entorno en producción ' +
    'para que los tokens de partida no se puedan falsificar.'
  );
}

function b64urlEncode(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf-8').toString('base64url');
}

function b64urlDecode(str) {
  return JSON.parse(Buffer.from(str, 'base64url').toString('utf-8'));
}

function sign(payloadB64) {
  return crypto.createHmac('sha256', SECRET).update(payloadB64).digest('base64url');
}

/** Crea un token a partir del estado de la partida. */
function encodeState(state) {
  const payload = b64urlEncode(state);
  return `${payload}.${sign(payload)}`;
}

/**
 * Verifica y decodifica un token.
 * Devuelve el estado, o null si la firma no es válida o el token está corrupto.
 */
function decodeState(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, firma] = token.split('.');
  if (!payload || !firma) return null;

  const esperada = sign(payload);
  // Comparación en tiempo constante para no filtrar información por timing
  const a = Buffer.from(firma);
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    return b64urlDecode(payload);
  } catch {
    return null;
  }
}

/**
 * Deriva bytes pseudoaleatorios de un mensaje usando la clave del juego.
 *
 * Es lo que permite sortear la pregunta de cada nivel y el orden de las opciones
 * SIN guardarlos en el token: basta con llevar la semilla y volver a derivar en
 * cada petición. Dos ventajas:
 *  - El resultado es estable dentro de una partida, así que el 50:50, el público
 *    y la respuesta ven exactamente la misma pregunta y el mismo orden.
 *  - Como la derivación va firmada con GAME_SECRET, que solo conoce el servidor,
 *    el cliente no puede deducir qué le va a tocar aunque lea su propio token y
 *    tenga delante el banco de preguntas del repositorio público.
 */
function derivar(mensaje) {
  return crypto.createHmac('sha256', SECRET).update(String(mensaje)).digest();
}

/** Estado inicial de una partida nueva. */
function nuevaPartida(playerName) {
  return {
    v: 2,
    playerName: String(playerName || 'Jugador').slice(0, 40),
    level: 1,
    status: 'playing', // playing | won | lost | quit
    prize: '0€',
    jokers: { fifty: true, public: true, phone: true },
    // Semilla de la partida: de ella se derivan las preguntas y el orden de las
    // opciones. Es lo único que hace falta guardar para que la partida no cambie.
    seed: crypto.randomBytes(9).toString('base64url'),
    startedAt: Date.now()
  };
}

module.exports = { encodeState, decodeState, nuevaPartida, derivar };
