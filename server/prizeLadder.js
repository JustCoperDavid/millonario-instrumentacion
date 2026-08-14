const { ESCALERA, NIVELES_SEGUROS, TOTAL_NIVELES } = require('./questions');

/** Premio correspondiente a superar un nivel dado. */
function prizeForLevel(nivel) {
  if (nivel < 1) return '0€';
  const idx = Math.min(nivel, ESCALERA.length) - 1;
  return ESCALERA[idx];
}

/** Premio garantizado si el jugador falla en `nivel` (último punto seguro superado). */
function guaranteedPrizeIfFailAt(nivel) {
  const lastSafe = NIVELES_SEGUROS.filter(n => n < nivel).sort((a, b) => b - a)[0];
  if (!lastSafe) return '0€';
  return prizeForLevel(lastSafe);
}

/** Convierte "32.000€" -> 32000, para comparar y ordenar premios. */
function prizeValue(s) {
  return Number(String(s).replace(/[^\d]/g, '')) || 0;
}

module.exports = {
  ESCALERA,
  NIVELES_SEGUROS,
  TOTAL_NIVELES,
  prizeForLevel,
  guaranteedPrizeIfFailAt,
  prizeValue
};
