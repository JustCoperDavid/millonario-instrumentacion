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

- **15 preguntas** de dificultad creciente, una por nivel, **sorteadas en cada partida** de un banco de 105 (7 candidatas por nivel).
- **Las opciones se barajan** en cada partida: la respuesta correcta no cae siempre en la misma letra.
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
| Contenido | JSON estático | `data/preguntas.json`, 105 preguntas, viaja en el bundle |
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

### Decisión de arquitectura clave: cómo se sortea la pregunta sin guardar nada

Cada nivel tiene **7 preguntas candidatas** y las 4 opciones se barajan. Eso plantea un problema: el sorteo tiene que ser **estable durante toda la partida** (si el 50:50 elimina dos opciones y luego el barajado cambiara, señalaría las equivocadas) pero **no puede guardarse en servidor**, porque no hay estado.

La opción evidente sería meter en el token qué pregunta ha tocado y cómo se barajó. **Es justo lo que no se hace**, y el motivo es que `data/preguntas.json` está en un repositorio público: cualquiera podría leer su propio token, cruzarlo con el JSON de GitHub y sacar la respuesta.

La solución adoptada (`server/seleccion.js`): el token lleva solo una **semilla aleatoria** de 12 caracteres, y de ella se derivan la pregunta y el orden con la clave privada del servidor.

```
bytes  = HMAC-SHA256("<semilla>:<nivel>", GAME_SECRET)
pregunta   = candidatas[ bytes[0..3] % 7 ]
orden      = PERMUTACIONES[ bytes[4..7] % 24 ]
```

- **Estable:** misma semilla y mismo nivel dan siempre el mismo resultado, en cualquier petición.
- **Impredecible:** sin `GAME_SECRET` no se puede reproducir la derivación, así que leer el token no revela nada aunque se tenga el banco delante.
- **No engorda el token:** la semilla ocupa lo mismo decida lo que decida.

`preguntaDeNivel()` devuelve la pregunta con las opciones ya barajadas y `respuesta_correcta` **reapuntada a su nueva posición**. Así, todo lo que hay aguas abajo (comprobar la respuesta, los tres comodines) sigue trabajando con la posición que realmente ve el jugador y no necesita saber nada del barajado.

> ⚠️ Esto ata el contenido de las partidas a `GAME_SECRET`: al rotar el secreto, además de invalidar los tokens en curso, cambia qué pregunta le tocaría a una semilla dada. Es irrelevante en la práctica, pero conviene saberlo.

### Estructura de carpetas

```
millonario-instrumentacion/
├── CLAUDE.md                  # ESTE ARCHIVO — documento vivo del proyecto
├── README.md                  # Guía breve de instalación y despliegue
├── vercel.json                # Rewrites de /api/* y cabeceras de PWA
├── package.json
├── data/
│   └── preguntas.json         # BANCO DE PREGUNTAS — fuente de verdad del contenido (105)
├── api/
│   └── index.js               # Entrypoint serverless de Vercel (envuelve server/app.js)
├── server/
│   ├── app.js                 # App Express SIN listen() — reutilizable local y serverless
│   ├── index.js               # Entrypoint local (hace listen)
│   ├── questions.js           # Carga del JSON, índice por nivel + sanitizado
│   ├── seleccion.js           # Sorteo de pregunta y barajado de opciones desde la semilla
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
│   ├── planta-3d/index.html   # Página aparte: mapa 3D de la planta de Palos (no es parte del juego)
│   ├── icons/                 # Iconos 192/512/maskable
│   ├── css/style.css
│   └── js/game.js             # Toda la lógica de cliente
├── scripts/
│   └── generar-iconos.js      # Regenera los iconos PWA (npm run icons)
└── test/
    └── smoke.test.js          # 26 pruebas de humo, sin dependencias externas
```

---

## 3. Cómo trabajar en el proyecto

```bash
npm install     # instalar dependencias
npm start       # servidor local en http://localhost:3000
npm test        # 26 pruebas de humo (deben pasar TODAS antes de commitear)
npm run icons   # regenerar iconos PWA (requiere: npm i -D sharp)
```

### Reglas para quien toque el código (humano o Claude Code)

1. **`npm test` debe pasar al 100 % antes de cualquier commit.** No hay CI todavía; el test es la red de seguridad.
2. **La respuesta correcta nunca puede llegar al cliente.** Cualquier endpoint nuevo debe pasar por `sanitizeQuestion()`. Hay un test que lo verifica.
3. **Sin frameworks de frontend ni build step.** Es una decisión deliberada: el proyecto debe poder abrirse y entenderse leyendo tres archivos. No introducir React/Vue/Tailwind sin discutirlo antes.
4. **Nada de estado en memoria del servidor para la partida.** Rompería el despliegue serverless. El estado va en el token.
5. **El contenido se edita solo en `data/preguntas.json`.** No hardcodear preguntas en el código. Para ampliar el banco basta con añadir objetos al array: el sorteo las recoge solo, sin tocar una línea de código.
   - **No coloques la respuesta correcta pensando en la posición.** Da igual el índice que pongas: las opciones se barajan en cada partida. En el banco actual casi todas están en el índice 0 y el juego las reparte al 25 % por letra.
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

- `respuesta_correcta` es el **índice 0-3** dentro de `opciones`, no la letra. Es la posición **en el JSON**, no la que verá el jugador: el barajado la recoloca en cada partida.
- `explicacion` es **obligatoria**: es el valor didáctico del juego y hay un test que exige más de 10 caracteres.
- `nivel` **se repite a propósito**: hay 7 preguntas por nivel y el juego sortea una. Hay un test que exige al menos 2 por nivel para que el sorteo tenga sentido.
- Las 4 `opciones` deben ser **distintas entre sí** y el enunciado no puede estar duplicado en el banco; hay tests para ambas cosas.

### Categorías en uso

`Sensores y medición` · `Señales y comunicaciones` · `Control y automatización` · `Válvulas y actuadores` · `Seguridad instrumentada` · `Calibración y metrología` · `Documentación técnica` · `Instalación y montaje` · `Diagnóstico y averías` · `Áreas clasificadas y ATEX`

Las tres últimas se añadieron para dar cabida a **situaciones reales de campo**: montaje y puesta en marcha, diagnóstico de averías y trabajo en zona clasificada.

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

**Versión 2.1.0** — Funcional y **desplegada en producción**: https://millonario-instrumentacion.vercel.app

✅ Implementado:

- **105 preguntas** (7 por nivel) cubriendo 10 categorías, con fuerte peso de situaciones de campo
- **Sorteo de pregunta y barajado de opciones** en cada partida, derivados de una semilla firmada
- Mecánica completa: niveles, puntos seguros, 3 comodines, retirada
- Estado de partida sin BD mediante token firmado
- Partida guardada en el dispositivo («Continuar partida guardada»)
- Ranking local, con ranking global opcional vía Turso
- PWA instalable, responsive de 320 px a escritorio
- 26 pruebas de humo en verde

⏳ Pendiente / ideas:

1. Seguir ampliando el banco. Con 7 preguntas por nivel ya hay ~4,75 × 10¹² combinaciones, pero **más candidatas por nivel reducen la repetición percibida** en jugadores habituales.
2. Añadir categorías todavía sin cubrir: analizadores de proceso en línea, Ethernet/IP y PROFINET, y redes industriales de planta.
3. Imágenes y esquemas en las preguntas (símbolos P&ID, fotos de instrumentos).
4. Modo contrarreloj y modo repaso por categoría.
5. Sonidos y música de tensión.
6. CI en GitHub Actions que ejecute `npm test` en cada push.
7. Protección anti-*replay* del token (ver limitación en §2).

---

## Registro de cambios

> Añadir una entrada por cada modificación relevante. Lo más reciente arriba.

### 20/12/2026 — Página aparte con el mapa 3D de la planta de Palos

No toca el juego: se aloja aquí solo para aprovechar el despliegue en Vercel.

- **`public/planta-3d/index.html` (versión gratuita, la que se sirve ahora)**: maqueta 3D con Three.js sobre imagen de satélite de Esri (`sat.jpg`, 2 × 2 km, ~1 m/px) y los tanques levantados en relieve a partir de la imagen. No necesita clave ni facturación. URL: https://millonario-instrumentacion.vercel.app/planta-3d/
- **`public/planta-3d/google.html` (versión de pago, en espera)**: vista 3D fotorrealista con los **3D Maps de la Maps JavaScript API** (`Map3DElement`, `v=beta`). Funciona en cuanto el proyecto de Google Cloud tenga facturación (hoy da `BillingNotEnabledMapError`; Google pide un prepago reembolsable de 30 € para activarla). URL: https://millonario-instrumentacion.vercel.app/planta-3d/google.html
- **Primero se probó con Photorealistic 3D Tiles (Map Tiles API + CesiumJS) y se descartó**: desde el 8/7/2025 Google no las sirve a proyectos con facturación en el EEE (la API responde 403/404). Google propone los 3D Maps de la Maps JavaScript API como alternativa.
- **Diagnóstico en pantalla**: la página captura los errores que la Maps JavaScript API solo escribe en la consola (`ApiTargetBlockedMapError`, `RefererNotAllowedMapError`, etc.) y los muestra traducidos, para poder depurar desde el móvil.
- **La clave de Google va en el propio HTML** (es una clave de navegador, visible por diseño). Debe estar restringida en Google Cloud al dominio `millonario-instrumentacion.vercel.app` y a la Maps JavaScript API.
- **`public/sw.js`**: ignora `/planta-3d`, porque el respaldo de navegación guardaba cualquier página navegada como `/index.html` y habría sustituido el juego en la caché offline. No cambia el *app shell*, así que no hace falta subir `CACHE`.

### 2.1.0 — 14/08/2026 — Banco de 105 preguntas, sorteo y barajado de opciones

Motivo: con 15 preguntas fijas y las opciones siempre en el mismo orden, jugar dos veces bastaba para memorizar la secuencia de letras y ganar el millón sin leer los enunciados.

- **Banco ampliado de 15 a 105 preguntas**, 7 por nivel, todas con explicación didáctica.
- **Enfoque en trabajo de campo**: diagnóstico de lazos (0 mA, NAMUR NE43, ruido de variadores), montaje (sifones de vapor, manifolds, termopozos, líneas de impulsión), puesta en marcha (*loop check*, doble raíz cuadrada) y trabajo en zona clasificada.
- **Tres categorías nuevas**: `Instalación y montaje`, `Diagnóstico y averías` y `Áreas clasificadas y ATEX`.
- **Añadido `server/seleccion.js`**: sortea la pregunta de cada nivel y baraja las 4 opciones a partir de una semilla, derivando con HMAC y `GAME_SECRET`. Ver §2.
- **`server/session.js`**: el estado incorpora `seed` y expone `derivar()`. Estado ahora `v: 2`.
- **`server/questions.js`**: índice de preguntas por nivel; `TOTAL_NIVELES` pasa a contar niveles distintos, no preguntas.
- **`server/routes/game.js`**: todas las rutas usan la misma pregunta derivada, de modo que los comodines y la corrección coinciden con lo que ve el jugador.
- **Sin cambios en el cliente**: `public/js/game.js` ya renderizaba las opciones en el orden recibido, así que no hace falta subir la versión de `CACHE` en `sw.js`.
- **Pruebas de 16 a 26.** Las que asumían respuesta fija por nivel ahora derivan la correcta desde la semilla del token. Nuevas: variación de la posición correcta, variación de pregunta entre partidas, estabilidad dentro de una partida, integridad del barajado, cobertura del sorteo y validación del banco completo.
- **Medido sobre 20.000 partidas:** la correcta cae en A/B/C/D un 25,1 / 24,9 / 24,9 / 25,1 %, y las 7 candidatas de cada nivel salen ~14,3 % cada una.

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
