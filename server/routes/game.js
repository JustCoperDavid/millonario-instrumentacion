const express = require('express');
const { sanitizeQuestion } = require('../questions');
const { preguntaDeNivel } = require('../seleccion');
const ladder = require('../prizeLadder');
const { encodeState, decodeState, nuevaPartida } = require('../session');
const { guardarPartida } = require('../rankingStore');

const router = express.Router();

// La pregunta del nivel actual, sorteada a partir de la semilla de la partida y
// con las opciones ya barajadas. Al derivarse siempre igual, todas las rutas de
// una misma partida ven exactamente la misma pregunta y el mismo orden.
function preguntaActual(state) {
  return preguntaDeNivel(state.seed, state.level);
}

/** Construye la respuesta que se envía al cliente a partir del estado interno. */
function payload(state, extra = {}) {
  const question = state.status === 'playing'
    ? sanitizeQuestion(preguntaActual(state))
    : null;

  return {
    token: encodeState(state),
    playerName: state.playerName,
    currentLevel: state.level,
    status: state.status,
    prizeWon: state.prize,
    jokers: state.jokers,
    escalera: ladder.ESCALERA,
    nivelesSeguro: ladder.NIVELES_SEGUROS,
    totalNiveles: ladder.TOTAL_NIVELES,
    question,
    ...extra
  };
}

/** Middleware: valida el token recibido y deja el estado en req.gameState. */
function requireState(req, res, next) {
  const token = req.body?.token || req.query?.token;
  const state = decodeState(token);
  if (!state) {
    return res.status(400).json({ error: 'Token de partida inválido o ausente' });
  }
  req.gameState = state;
  next();
}

/** Middleware: exige que la partida siga en curso. */
function requirePlaying(req, res, next) {
  if (req.gameState.status !== 'playing') {
    return res.status(400).json({ error: 'La partida ya ha finalizado' });
  }
  next();
}

// --- Iniciar partida nueva ---
router.post('/start', (req, res) => {
  const state = nuevaPartida(req.body?.playerName);
  res.json(payload(state));
});

// --- Consultar estado a partir de un token (permite retomar una partida) ---
router.post('/state', requireState, (req, res) => {
  res.json(payload(req.gameState));
});

// --- Responder la pregunta actual ---
router.post('/answer', requireState, requirePlaying, async (req, res) => {
  const state = req.gameState;
  const question = preguntaActual(state);
  if (!question) {
    return res.status(400).json({ error: 'No hay pregunta para este nivel' });
  }

  const correcto = Number(req.body.opcion) === question.respuesta_correcta;

  if (correcto) {
    state.prize = ladder.prizeForLevel(state.level);
    if (state.level >= ladder.TOTAL_NIVELES) {
      state.status = 'won';
    } else {
      state.level += 1;
    }
  } else {
    state.status = 'lost';
    state.prize = ladder.guaranteedPrizeIfFailAt(state.level);
  }

  if (state.status !== 'playing') {
    await guardarPartida({
      playerName: state.playerName,
      prizeWon: state.prize,
      status: state.status,
      levelReached: state.level
    });
  }

  res.json(payload(state, {
    ultimaRespuesta: {
      correcto,
      respuestaCorrectaIndex: question.respuesta_correcta,
      explicacion: question.explicacion
    }
  }));
});

// --- Retirarse conservando el premio de la última pregunta superada ---
router.post('/quit', requireState, requirePlaying, async (req, res) => {
  const state = req.gameState;

  const premioSuperado = state.level > 1 ? ladder.prizeForLevel(state.level - 1) : '0€';
  const premioGarantizado = ladder.guaranteedPrizeIfFailAt(state.level);
  state.prize = ladder.prizeValue(premioGarantizado) > ladder.prizeValue(premioSuperado)
    ? premioGarantizado
    : premioSuperado;
  state.status = 'quit';

  await guardarPartida({
    playerName: state.playerName,
    prizeWon: state.prize,
    status: state.status,
    levelReached: state.level
  });

  res.json(payload(state));
});

// --- Comodín 50:50 ---
router.post('/joker/fifty', requireState, requirePlaying, (req, res) => {
  const state = req.gameState;
  if (!state.jokers.fifty) return res.status(400).json({ error: 'Comodín ya usado' });

  const question = preguntaActual(state);
  const incorrectas = [0, 1, 2, 3].filter(i => i !== question.respuesta_correcta);
  const eliminar = incorrectas.sort(() => Math.random() - 0.5).slice(0, 2);

  state.jokers.fifty = false;
  res.json({ ...payload(state), eliminarOpciones: eliminar });
});

// --- Comodín "Pregunta al público" ---
router.post('/joker/public', requireState, requirePlaying, (req, res) => {
  const state = req.gameState;
  if (!state.jokers.public) return res.status(400).json({ error: 'Comodín ya usado' });

  const question = preguntaActual(state);
  // El público acierta más en niveles bajos y duda más en los altos
  const fiabilidad = Math.max(0.35, 0.85 - state.level * 0.03);
  const pesos = [0, 1, 2, 3].map(i =>
    i === question.respuesta_correcta
      ? fiabilidad * 100 + Math.random() * 15
      : Math.random() * 25
  );
  const suma = pesos.reduce((a, b) => a + b, 0);
  const porcentajes = pesos.map(p => Math.round((p / suma) * 100));
  porcentajes[question.respuesta_correcta] += 100 - porcentajes.reduce((a, b) => a + b, 0);

  state.jokers.public = false;
  res.json({ ...payload(state), porcentajes });
});

// --- Comodín "Llamada a un experto" ---
router.post('/joker/phone', requireState, requirePlaying, (req, res) => {
  const state = req.gameState;
  if (!state.jokers.phone) return res.status(400).json({ error: 'Comodín ya usado' });

  const question = preguntaActual(state);
  // El experto acierta menos según sube la dificultad
  const probabilidad = Math.max(0.5, 0.9 - state.level * 0.025);
  const acierta = Math.random() < probabilidad;
  const letras = ['A', 'B', 'C', 'D'];

  let sugerencia, confianza, mensaje;
  if (acierta) {
    sugerencia = question.respuesta_correcta;
    confianza = 60 + Math.round(Math.random() * 35);
    mensaje = `Esa la tengo clara: yo iría con la ${letras[sugerencia]}.`;
  } else {
    const opciones = [0, 1, 2, 3].filter(i => i !== question.respuesta_correcta);
    sugerencia = opciones[Math.floor(Math.random() * opciones.length)];
    confianza = 30 + Math.round(Math.random() * 25);
    mensaje = `Uf, esta no la domino tanto... yo diría la ${letras[sugerencia]}, pero no me hagas mucho caso.`;
  }

  state.jokers.phone = false;
  res.json({ ...payload(state), sugerencia, confianza, mensaje });
});

module.exports = router;
