# CLAUDE.md — Millonario de Instrumentación Industrial

> **Qué es este archivo.** Es el documento vivo del proyecto: la fuente de verdad sobre qué es la app, cómo está construida, por qué se tomó cada decisión y en qué estado está ahora mismo.
>
> **Cómo usarlo.** Claude Code lee este archivo automáticamente al abrir el proyecto. Cualquier cambio relevante en la app debe reflejarse aquí **en el mismo commit**. Al final está el [Registro de cambios](#registro-de-cambios), que se actualiza en cada modificación.

---

## 1. Qué es la app

Juego de preguntas y respuestas con la mecánica de *¿Quién quiere ser millonario?*, con contenido íntegramente sobre **instrumentación industrial**. Pensado tanto para entretener como para repasar conceptos de campo.

- **Público objetivo:** técnicos e ingenieros de instrumentación, y gente que se inicia en el sector.
- **Plataforma:** aplicación web (PWA) instalable en móvil, desplegada en Vercel.
- **Idioma:** español, con terminología técnica de campo.

### Mecánica

- **15 preguntas** de dificultad creciente, una por nivel.
- **Escalera de premios** de 100 € a 1.000.000 €.
- **2 puntos seguros:** nivel 5 (1.000 €) y nivel 10 (32.000 €). Si fallas después de superarlos, te llevas ese importe garantizado.
- **3 comodines**, uno por partida:
  - `50:50` — elimina dos respuestas incorrectas.
  - `👥 Público` — porcentajes simulados; su fiabilidad **baja según sube el nivel**.
  - `📞 Experto` — un ingeniero simulado sugiere respuesta; **acierta menos en niveles altos**.
- **Retirarse** en cualquier momento conservando el premio de la última pregunta superada.
- Al terminar cada partida se muestra la **explicación didáctica** de la pregunta fallada.

---

## 2. Stack y arquitectura

| Capa | Tecnología | Notas |
|---|---|---|
| Frontend | HTML + CSS + JS puro | Sin frameworks ni build step, deliberadamente |
| Backend | Node.js + Express | Se ejecuta como función serverless en Vercel |
| Contenido | JSON estático | `data/preguntas.json`, viaja en el bundle |
| Sesión de partida | Token firmado HMAC-SHA256 | **Sin base de datos** |
| Ranking | Turso (libSQL) *opcional* | Con fallback a memoria + localStorage |
| Hosting | Vercel (plan Hobby) | Despliegue automático desde GitHub |

### Decisión de arquitectura clave: por qué no hay base de datos para el juego

La primera versión usaba SQLite con `better-sqlite3` y guardaba el estado de cada partida en el servidor. **Eso no funciona en Vercel**: las funciones serverless son efímeras, no tienen disco persistente ni memoria compartida entre invocaciones. El archivo `.sqlite` se perdería en cada despliegue y no se compartiría entre instancias.

La solución adoptada: **el estado de la partida viaja en el cliente dentro de un token firmado** (`server/session.js`).

```
token = base64url(JSON del estado) + "." + HMAC-SHA256(payload, GAME_SECRET)
```

- El cliente **puede leer** el estado, pero **no puede modificarlo** sin invalidar la firma.
- La **respuesta correcta nunca sale del servidor** (`sanitizeQuestion()` la elimina antes de responder).
- Resultado: el juego funciona en Vercel **con cero configuración y sin servicios externos**.

**Limitación conocida y aceptada:** al no haber estado en servidor, un jugador podría guardar un token antiguo y reutilizarlo para repetir una pregunta fallada o volver a gastar un comodín (*replay*). Para un juego de repaso técnico se considera asumible. Si algún día importa (por ejemplo, un ranking global competitivo), la solución es guardar en Turso un identificador de partida con un contador de paso y validarlo en cada petición.

### Estructura de carpetas

```
millonario-instrumentacion/
├── CLAUDE.md                  # ESTE ARCHIVO — documento vivo del proyecto
├── README.md                  # Guía breve de instalación y despliegue
├── vercel.json                # Rewrites de /api/* y cabeceras de PWA
├── package.json
├── data/
│   └── preguntas.json         # BANCO DE PREGUNTAS — fuente de verdad del contenido
├── api/
│   └── index.js               # Entrypoint serverless de Vercel (envuelve server/app.js)
├── server/
│   ├── app.js                 # App Express SIN listen() — reutilizable local y serverless
│   ├── index.js               # Entrypoint local (hace listen)
│   ├── questions.js           # Carga del JSON + sanitizado (quita la respuesta correcta)
│   ├── session.js             # Tokens firmados HMAC — el corazón del estado sin BD
│   ├── prizeLadder.js         # Escalera de premios y puntos seguros
│   ├── rankingStore.js        # Adaptador: Turso si hay env vars, si no memoria
│   └── routes/
│       ├── game.js            # /api/game/* — partida y comodines
│       └── ranking.js         # /api/ranking
├── public/
│   ├── index.html
│   ├── manifest.json          # Metadatos de instalación PWA
│   ├── sw.js                  # Service worker (app shell offline)
│   ├── icons/                 # Iconos 192/512/maskable
│   ├── css/style.css
│   └── js/game.js             # Toda la lógica de cliente
├── scripts/
│   └── generar-iconos.js      # Regenera los iconos PWA (npm run icons)
└── test/
    └── smoke.test.js          # 16 pruebas de humo, sin dependencias externas
```

---

## 3. Cómo trabajar en el proyecto

```bash
npm install     # instalar dependencias
npm start       # servidor local en http://localhost:3000
npm test        # 16 pruebas de humo (deben pasar TODAS antes de commitear)
npm run icons   # regenerar iconos PWA (requiere: npm i -D sharp)
```

### Reglas para quien toque el código (humano o Claude Code)

1. **`npm test` debe pasar al 100 % antes de cualquier commit.** No hay CI todavía; el test es la red de seguridad.
2. **La respuesta correcta nunca puede llegar al cliente.** Cualquier endpoint nuevo debe pasar por `sanitizeQuestion()`. Hay un test que lo verifica.
3. **Sin frameworks de frontend ni build step.** Es una decisión deliberada: el proyecto debe poder abrirse y entenderse leyendo tres archivos. No introducir React/Vue/Tailwind sin discutirlo antes.
4. **Nada de estado en memoria del servidor para la partida.** Rompería el despliegue serverless. El estado va en el token.
5. **El contenido se edita solo en `data/preguntas.json`.** No hardcodear preguntas en el código.
6. **Actualizar este archivo en el mismo commit** que el cambio, incluyendo una línea en el [Registro de cambios](#registro-de-cambios).
7. **Español** en interfaz, comentarios, commits y documentación.

### Formato de una pregunta

```json
{
  "nivel": 7,
  "categoria": "Control y automatización",
  "dificultad": "media-alta",
  "pregunta": "En un controlador PID, ¿qué acción elimina el error en estado estacionario?",
  "opciones": ["Proporcional (P)", "Integral (I)", "Derivativa (D)", "Filtro de ruido"],
  "respuesta_correcta": 1,
  "explicacion": "La acción integral acumula el error en el tiempo...",
  "punto_seguro": false
}
```

- `respuesta_correcta` es el **índice 0-3** dentro de `opciones`, no la letra.
- `explicacion` es **obligatoria**: es el valor didáctico del juego y hay un test que exige más de 10 caracteres.
- `nivel` debe ser único; hay un test que detecta duplicados.

### Categorías en uso

`Sensores y medición` · `Señales y comunicaciones` · `Control y automatización` · `Válvulas y actuadores` · `Seguridad instrumentada` · `Calibración y metrología` · `Documentación técnica`

---

## 4. API

Todas las rutas del juego son **POST** y reciben el `token` en el cuerpo (salvo `/start`).

| Método | Ruta | Cuerpo | Descripción |
|---|---|---|---|
| POST | `/api/game/start` | `{ playerName }` | Inicia partida, devuelve token y pregunta 1 |
| POST | `/api/game/state` | `{ token }` | Recupera una partida guardada |
| POST | `/api/game/answer` | `{ token, opcion }` | Responde (`opcion` = índice 0-3) |
| POST | `/api/game/quit` | `{ token }` | Se retira con el premio acumulado |
| POST | `/api/game/joker/fifty` | `{ token }` | 50:50 → `{ eliminarOpciones: [i, j] }` |
| POST | `/api/game/joker/public` | `{ token }` | Público → `{ porcentajes: [a,b,c,d] }` |
| POST | `/api/game/joker/phone` | `{ token }` | Experto → `{ sugerencia, confianza, mensaje }` |
| GET | `/api/ranking` | — | `{ global: bool, ranking: [...] }` |
| GET | `/api/health` | — | Comprobación de estado |

**Importante:** toda respuesta devuelve un `token` **nuevo y actualizado**. El cliente debe reemplazar siempre el suyo por el último recibido, incluso tras usar un comodín.

---

## 5. Despliegue en Vercel

### Primer despliegue

1. Subir el repositorio a GitHub.
2. En [vercel.com](https://vercel.com) → **Add New… → Project** → importar el repositorio.
3. Framework Preset: **Other**. No hay build command ni output directory: Vercel detecta `api/` y `public/` automáticamente.
4. **Deploy**.

No hace falta configurar nada más: el juego funciona tal cual.

### Variables de entorno

| Variable | ¿Obligatoria? | Para qué |
|---|---|---|
| `GAME_SECRET` | Recomendada | Clave HMAC que firma los tokens. **Definir en producción** con una cadena larga y aleatoria; si no, se usa una por defecto que está en el repo público. |
| `TURSO_DATABASE_URL` | Opcional | Activa el ranking global |
| `TURSO_AUTH_TOKEN` | Opcional | Activa el ranking global |

Generar un secreto:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Se define en Vercel → Project → **Settings → Environment Variables**.

> ⚠️ Al cambiar `GAME_SECRET` se invalidan todas las partidas en curso (los tokens antiguos dejan de validar). No pasa nada, pero conviene saberlo.

### Ranking global con Turso

Por defecto el ranking es **local a cada dispositivo** (localStorage). Para tener un ranking global compartido:

1. Crear una base de datos gratuita en [turso.tech](https://turso.tech) (o desde el Marketplace de Vercel, que inyecta las variables automáticamente).
2. Definir `TURSO_DATABASE_URL` y `TURSO_AUTH_TOKEN` en Vercel.
3. Redesplegar. La tabla `ranking` se crea sola en la primera escritura.

El código detecta las variables y cambia de adaptador sin tocar nada más (`server/rankingStore.js`). Si Turso falla, cae a memoria sin romper la app.

---

## 6. PWA e instalación en el móvil

- `public/manifest.json` — nombre, iconos, colores, `display: standalone`.
- `public/sw.js` — cachea el *app shell* para arranque instantáneo y offline parcial. **Las rutas `/api/` nunca se cachean**, para que el estado del juego siempre venga del servidor.
- **Android/Chrome:** aparece el botón «📲 Instalar app» mediante el evento `beforeinstallprompt`.
- **iOS/Safari:** no soporta ese evento, así que se muestra la instrucción manual (Compartir → Añadir a pantalla de inicio).

Al cambiar archivos del *app shell*, **subir la versión de la constante `CACHE`** en `sw.js` (`millonario-ins-v2` → `v3`) o los usuarios seguirán viendo la versión antigua.

---

## 7. Estado actual

**Versión 2.0.0** — Funcional y **desplegada en producción**: https://millonario-instrumentacion.vercel.app

✅ Implementado:

- 15 preguntas cubriendo las 7 categorías
- Mecánica completa: niveles, puntos seguros, 3 comodines, retirada
- Estado de partida sin BD mediante token firmado
- Partida guardada en el dispositivo («Continuar partida guardada»)
- Ranking local, con ranking global opcional vía Turso
- PWA instalable, responsive de 320 px a escritorio
- 16 pruebas de humo en verde

⏳ Pendiente / ideas:

1. **Ampliar el banco a 100+ preguntas** y sortear cuál sale en cada nivel, para que las partidas no se repitan. *Es la mejora de mayor impacto.*
2. Añadir categorías: analizadores de proceso, ATEX, Ethernet/IP, OPC-UA, lazos de seguridad.
3. Imágenes y esquemas en las preguntas (símbolos P&ID, fotos de instrumentos).
4. Modo contrarreloj y modo repaso por categoría.
5. Sonidos y música de tensión.
6. CI en GitHub Actions que ejecute `npm test` en cada push.
7. Protección anti-*replay* del token (ver limitación en §2).

---

## Registro de cambios

> Añadir una entrada por cada modificación relevante. Lo más reciente arriba.

### 14/08/2026 — Publicación en GitHub y despliegue en producción

La aplicación ya está en línea. No hay cambios de código: solo publicación e infraestructura.

- **URL pública del juego:** https://millonario-instrumentacion.vercel.app
- **Repositorio:** https://github.com/JustCoperDavid/millonario-instrumentacion (público)
- **Rama por defecto renombrada** de `master` a `main`.
- **Proyecto Vercel** `millonario-instrumentacion` (equipo `just-coper-s-projects`), preset *Other*, sin build command ni output directory.
- **`GAME_SECRET` definida en el entorno de producción** de Vercel con una cadena aleatoria de 32 bytes. Su valor **no está en el repositorio** ni en este archivo; para rotarla, ver §5.
- **Despliegue automático activado:** el repositorio de GitHub está conectado al proyecto, así que cada push a `main` despliega a producción y cada rama o PR genera un *preview*.
- **Verificado en producción:** `/api/health` responde `{"ok":true,"entorno":"vercel"}`, `/manifest.json` y `/` devuelven 200, `/api/game/start` entrega la pregunta de nivel 1 **sin filtrar `respuesta_correcta` ni `explicacion`**, y los tokens van firmados con el secreto de producción (no con el de desarrollo del repo).

### 2.0.0 — 14/08/2026 — Migración a Vercel + PWA

- **Eliminada la dependencia de SQLite/`better-sqlite3`** para el estado de partida: no es viable en serverless.
- **Añadido `server/session.js`**: estado de partida en token firmado HMAC-SHA256.
- **Reestructurado el backend**: `server/app.js` (sin `listen`) reutilizable por `server/index.js` (local) y `api/index.js` (Vercel).
- **Añadido `server/rankingStore.js`**: adaptador de ranking Turso/memoria con degradación elegante.
- **Convertido en PWA**: `manifest.json`, service worker, iconos generados, meta tags de iOS.
- **Rediseño responsive**: escalera de premios plegable en móvil, objetivos táctiles de 48 px, inputs a 16 px para evitar el zoom de iOS, soporte de *safe area* para pantallas con notch.
- **Añadidas funciones nuevas**: continuar partida guardada, ranking local, indicador de nivel y premio actual, botón de instalación.
- **Comodines mejorados**: la fiabilidad del público y del experto ahora decae con el nivel.
- **Añadido `test/smoke.test.js`**: 16 pruebas sin dependencias externas.
- **Añadido este CLAUDE.md.**

### 1.0.0 — 14/08/2026 — Versión inicial

- Juego base con Express + SQLite y frontend estático.
- Banco de 15 preguntas de instrumentación industrial con explicaciones.
- Escalera de premios, 2 puntos seguros, 3 comodines, ranking en SQLite.
