const express = require('express');
const { obtenerTop, usarTurso } = require('../rankingStore');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const top = await obtenerTop(20);
    res.json({ global: usarTurso, ranking: top });
  } catch (err) {
    console.error('Error obteniendo ranking:', err);
    res.status(500).json({ error: 'No se pudo obtener el ranking' });
  }
});

module.exports = router;
