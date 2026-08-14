// Punto de entrada de la función serverless en Vercel.
// Vercel invoca este handler para todas las rutas /api/* (ver vercel.json).
const app = require('../server/app');

module.exports = app;
