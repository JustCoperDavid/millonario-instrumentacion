// Punto de entrada para desarrollo local: node server/index.js
const app = require('./app');

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`🎮 Millonario de Instrumentación Industrial en http://localhost:${PORT}`);
});
