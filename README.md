# 🎮 Millonario de Instrumentación Industrial

Juego de preguntas tipo *¿Quién quiere ser millonario?* sobre **instrumentación industrial**: sensores, control, comunicaciones, válvulas, seguridad instrumentada, calibración y simbología.

Aplicación web instalable en el móvil (PWA), lista para desplegar en Vercel.

> 📘 **La documentación completa del proyecto está en [`CLAUDE.md`](./CLAUDE.md)**: arquitectura, decisiones técnicas, convenciones y registro de cambios. Ese es el archivo que debe mantenerse actualizado en cada modificación.

---

## Arrancar en local

```bash
npm install
npm start
```

Abre **http://localhost:3000**.

```bash
npm test    # 26 pruebas de humo
```

## Desplegar en Vercel

1. Sube el repositorio a GitHub.
2. En [vercel.com](https://vercel.com) → **Add New… → Project** → importa el repositorio.
3. Framework Preset: **Other** (sin build command).
4. **Deploy**.

Funciona sin configurar nada. Para producción conviene definir la variable `GAME_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Instalar en el móvil

- **Android/Chrome:** aparece el botón «📲 Instalar app» en la pantalla de inicio del juego.
- **iPhone/Safari:** botón Compartir ⬆️ → «Añadir a pantalla de inicio».

## Cómo se juega

15 preguntas de dificultad creciente, de 100 € a 1.000.000 €. Dos puntos seguros (niveles 5 y 10) que garantizan premio. Tres comodines: 50:50, público y llamada a un experto. Puedes retirarte cuando quieras conservando lo ganado.

Cada partida **sortea sus 15 preguntas** de un banco de 105 (7 candidatas por nivel) y **baraja las opciones**, así que la respuesta correcta no cae siempre en la misma letra y no hay dos partidas iguales.

Al fallar se muestra la explicación técnica de la respuesta correcta.

## Añadir preguntas

Edita `data/preguntas.json` (ver formato en [`CLAUDE.md`](./CLAUDE.md#formato-de-una-pregunta)) y ejecuta `npm test` para validar. Basta con añadir objetos al array indicando su `nivel`: el sorteo las recoge automáticamente, sin tocar código.
