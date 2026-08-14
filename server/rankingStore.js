// Almacén de ranking con adaptador intercambiable.
//
// - Si existen las variables TURSO_DATABASE_URL y TURSO_AUTH_TOKEN, se usa Turso
//   (libSQL, compatible con SQLite) y el ranking es GLOBAL y persistente.
// - Si no existen, se usa un almacén en memoria. En Vercel eso significa que el
//   ranking global no persiste, por lo que el cliente muestra su ranking local
//   (localStorage). El juego funciona igual, sin necesidad de configurar nada.
//
// Para activar el ranking global ver CLAUDE.md → "Ranking global con Turso".

const { prizeValue } = require('./prizeLadder');

const TURSO_URL = process.env.TURSO_DATABASE_URL;
const TURSO_TOKEN = process.env.TURSO_AUTH_TOKEN;
const usarTurso = Boolean(TURSO_URL && TURSO_TOKEN);

let client = null;
let initPromise = null;

async function getClient() {
  if (!usarTurso) return null;
  if (client) return client;
  // Cliente HTTP puro: sin dependencias nativas, ideal para serverless
  const { createClient } = require('@libsql/client/web');
  client = createClient({ url: TURSO_URL, authToken: TURSO_TOKEN });
  return client;
}

async function init() {
  if (!usarTurso) return;
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const c = await getClient();
    await c.execute(`
      CREATE TABLE IF NOT EXISTS ranking (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_name TEXT NOT NULL,
        prize_won TEXT NOT NULL,
        prize_value INTEGER NOT NULL,
        status TEXT NOT NULL,
        level_reached INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
  })();
  return initPromise;
}

// Fallback en memoria (válido para desarrollo local y para no romper en producción)
const memoria = [];

async function guardarPartida({ playerName, prizeWon, status, levelReached }) {
  const registro = {
    player_name: playerName,
    prize_won: prizeWon,
    prize_value: prizeValue(prizeWon),
    status,
    level_reached: levelReached,
    created_at: new Date().toISOString()
  };

  if (usarTurso) {
    try {
      await init();
      const c = await getClient();
      await c.execute({
        sql: `INSERT INTO ranking (player_name, prize_won, prize_value, status, level_reached)
              VALUES (?, ?, ?, ?, ?)`,
        args: [registro.player_name, registro.prize_won, registro.prize_value, registro.status, registro.level_reached]
      });
      return;
    } catch (err) {
      console.error('Error guardando en Turso, se usa memoria:', err.message);
    }
  }

  memoria.push(registro);
  if (memoria.length > 500) memoria.shift();
}

async function obtenerTop(limite = 20) {
  if (usarTurso) {
    try {
      await init();
      const c = await getClient();
      const res = await c.execute({
        sql: `SELECT player_name, prize_won, status, level_reached, created_at
              FROM ranking ORDER BY prize_value DESC, created_at ASC LIMIT ?`,
        args: [limite]
      });
      return res.rows;
    } catch (err) {
      console.error('Error leyendo de Turso, se usa memoria:', err.message);
    }
  }

  return [...memoria]
    .sort((a, b) => b.prize_value - a.prize_value || a.created_at.localeCompare(b.created_at))
    .slice(0, limite);
}

module.exports = { guardarPartida, obtenerTop, usarTurso };
