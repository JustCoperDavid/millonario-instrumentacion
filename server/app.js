// App de Express SIN listen(), para poder reutilizarla tanto en el servidor
// local (server/index.js) como en la función serverless de Vercel (api/index.js).
const path = require('path');
const express = require('express');
const cors = require('cors');

const gameRoutes = require('./routes/game');
const rankingRoutes = require('./routes/ranking');

const app = express();

app.use(cors());
app.use(express.json());

app.use('/api/game', gameRoutes);
app.use('/api/ranking', rankingRoutes);

app.get('/api/health', (req, res) => {
  res.json({ ok: true, entorno: process.env.VERCEL ? 'vercel' : 'local' });
});

// Archivos estáticos (solo se usa en local; en Vercel los sirve la CDN)
app.use(express.static(path.join(__dirname, '..', 'public')));

module.exports = app;
