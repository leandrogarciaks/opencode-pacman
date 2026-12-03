# SPEC 03 — Power Pellets: píldoras de poder en las esquinas

> **Status:** Implementado
> **Depends on:** SPEC 01, SPEC 02
> **Date:** 2026-12-03
> **Objective:** Añadir cuatro píldoras de poder en las esquinas del laberinto que, al ser comidas, invierten el comportamiento de los fantasmas durante 300 frames para que Pac-Man pueda comérselos.

## Why this spec exists

Hasta ahora los fantasmas solo son una amenaza: cualquier colisión quita una vida. El Pac-Man clásico introduce un contraataque temporal con las bolitas grandes de las esquinas. Esta spec cierra ese hueco reutilizando el contador `frame` de `main.js`, sin reloj, igual que hicieron SPEC 01 y SPEC 02.

## Scope

**In:**

- Cuatro píldoras, una en cada esquina transitables del laberinto: `(1,1)`, `(26,1)`, `(1,29)` y `(26,29)` en `src/js/maze.js`.
- Un valor de tile nuevo `4` derivado del carácter `o` en `MAZE_STR`, sin alterar `#`, `.`, `-` ni espacios.
- Conteo independiente de píldoras en `createGame()` (`game.powerPellets`), distinto de `game.dotsRemaining`.
- Estado temporal `game.frightStartFrame` derivado del `frame` global: al comer una píldora se fija `game.frightStartFrame = frame` y el efecto dura `FRIGHT_FRAMES = 300` frames (5 s a 60 fps).
- Mientras el efecto está activo: inversión de dirección de todos los fantasmas liberados, velocidad reducida a `FRIGHT_GHOST_SPEED = 0.075` celdas/frame y huida de Pac-Man en `decideGhost()` (maximiza distancia Manhattan) en lugar de las reglas de SPEC 01.
- Colisión con fantasma asustado: el fantasma se elimina temporalmente, Pac-Man gana puntos y el fantasma regresa a la pen en estado `released: false`, `exiting: false`, `releaseFrame: null`.
- Puntaje por fantasma: `200` para el primero, `400` el segundo, `800` el tercero, `1600` el cuarto dentro del mismo efecto. El contador se reinicia al activarse cada píldora.
- Al terminar el efecto, velocidades y personalidades se restauran; los fantasmas en la pen vuelven a liberarse con `releaseGhosts()` usando el `frame` actual.
- Reinicio completo del estado de píldoras y de miedo en `createGame()` y en `resetPositions()` al perder una vida.
- Dibujo de las píldoras en `src/js/render.js` como círculos grandes que parpadean con `frame`, y dibujo de los fantasmas asustados en azul con ojos blancos cuando el efecto está activo.

**Out of scope (for future specs):**

- Modo "scatter" ni alternancia automática entre modos chase/fright.
- Sonido, animaciones nuevas de Pac-Man ni pantallas de pausa específicas para el efecto.
- Puntaje persistente ni records entre partidas.
- Cambios al laberinto (`MAZE_STR`) distintos a los cuatro caracteres de las píldoras; ni al túnel, la puerta ni la geometría de la pen.
- Cambios a la IA de caza de SPEC 01 fuera del estado asustado.
- Cambios a la velocidad de Pac-Man (`0.125`) ni a `BLINKY_SPEED = 0.15`, `RELEASE_FRAMES = 90` o `EXIT_TIMEOUT_FRAMES = 60`.
- Niveles adicionales, fantasmas extra ni colisiones entre fantasmas.

## Data model

`src/js/maze.js` — el comentario de tiles y el parser incorporan el nuevo carácter; las cuatro esquinas cambian de `.` a `o`:

```js
//   '#' pared(1) · '.' dot(2) · '-' puerta pen(3) · 'o' power pellet(4) · ' ' vacio(0)

function parseTile(ch) {
  if (ch === '#') return 1;
  if (ch === '.') return 2;
  if (ch === '-') return 3;
  if (ch === 'o') return 4;
  return 0;
}
```

Las cuatro filas afectadas quedan así (solo se cambia el carácter en las columnas 1 y 26):

```js
'#o............##............o#', // 1
'#o..........................o#', // 29
```

`src/js/game.js` — constantes nuevas:

```js
const POWER_PELLET = 4;
const FRIGHT_FRAMES = 300; // 5 s a 60 fps
const FRIGHT_GHOST_SPEED = 0.075; // mitad de GHOST_SPEED (0.1)
const EAT_GHOST_POINTS = 200; // se duplica por cada fantasma del mismo efecto
```

Estado nuevo en el objeto `game`:

```js
{
  // ...campos existentes
  powerPellets: 4,        // número de píldoras sin comer
  frightStartFrame: null, // frame en que se comió la última píldora; null = inactivo
  ghostsEaten: 0,         // fantasmas comidos en el efecto actual
}
```

Cada fantasma conserva su `speed` habitual y añade un flag de asustado derivado del estado global, no duplicado: `isFrightened(game)` se calcula como `game.frightStartFrame !== null && frame - game.frightStartFrame < FRIGHT_FRAMES`. Para ello `update()` pasa `frame` a las funciones que lo necesitan. No se guarda una copia del speed por fantasma: `moveGhost()` elige `FRIGHT_GHOST_SPEED` o `g.speed` según el estado.

Convenciones que se mantienen:

- Coordenadas en celdas, origen arriba-izquierda, `x` en `[0,27]`, `y` en `[0,30]`.
- Túnel solo en `TUNNEL_ROW = 14`; la puerta (`3`) bloquea a Pac-Man pero no a los fantasmas.
- `MAZE` es pristino; `game.grid` es la copia mutable.
- Todo tiempo se mide en frames del contador de `main.js`; nunca `performance.now()` ni `Date.now()`.

## Implementation plan

1. **`src/js/maze.js`:** añadir `o` al comentario de tiles, añadir `if ( ch === 'o' ) return 4` a `parseTile()` y cambiar los cuatro caracteres de las esquinas en `MAZE_STR` (filas 1 y 29, columnas 1 y 26). Comprobar en consola que `MAZE[1][1] === 4`, `MAZE[1][26] === 4`, `MAZE[29][1] === 4`, `MAZE[29][26] === 4` y que el resto de celdas no cambiaron.
2. **`src/js/game.js` (datos):** definir `POWER_PELLET`, `FRIGHT_FRAMES`, `FRIGHT_GHOST_SPEED` y `EAT_GHOST_POINTS`. En `createGame()`, contar los tiles `4` en `game.powerPellets` y los tiles `2` en `game.dotsRemaining` por separado, e inicializar `frightStartFrame: null` y `ghostsEaten: 0`. Verificar que una partida nueva arranca con `powerPellets === 4`.
3. **`src/js/game.js` (comer píldora):** en `movePacman()`, cuando la celda sea `POWER_PELLET`, ponerla a `0`, decrementar `game.powerPellets`, fijar `game.frightStartFrame = frame` y `game.ghostsEaten = 0`. `movePacman()` recibe `frame` desde `update()`. Comer una píldora ya activa reinicia el temporizador y el contador de puntos. Verificar que tras pasar por (1,1) con `frame = 100` queden 3 píldoras y `frightStartFrame === 100`.
4. **`src/js/game.js` (estado asustado):** crear `isFrightened( game, frame )` y `activateFright( game, frame )`. En `update()`, antes de mover fantasmas, si `game.frightStartFrame !== null && frame - game.frightStartFrame >= FRIGHT_FRAMES`, fijar `frightStartFrame = null`, `ghostsEaten = 0` y restaurar las velocidades normales. `moveGhost()` usa `FRIGHT_GHOST_SPEED` cuando está asustado. Verificar que con `frightStartFrame = 100` el efecto sigue activo en 399 y ya no en 400.
5. **`src/js/game.js` (inversión inicial):** al activarse el efecto por primera vez (o al reiniciarlo con otra píldora), invertir `g.dir` de todos los fantasmas con `released === true` mediante `OPPOSITE[ g.dir ]`, sin importar si están `exiting`. Verificar que un fantasma con `dir === 'left'` queda con `dir === 'right'` en el mismo frame en que se come la píldora.
6. **`src/js/game.js` (huida):** en `decideGhost()`, cuando `isFrightened( game, frame )` sea `true`, elegir la dirección que **maximiza** la distancia Manhattan desde la celda siguiente hasta Pac-Man usando `chooseByTarget( g, choices, px, py, true )`, ignorando la personalidad del fantasma. Mantener el filtro de callejones y el fallback de dirección estable de SPEC 02. Verificar que, ante la misma posición, un Blinky asustado elige la dirección contraria a la de un Blinky normal.
7. **`src/js/game.js` (comer fantasmas):** en el bucle de colisiones de `update()`, si hay colisión y el fantasma está asustado: sumar `EAT_GHOST_POINTS * Math.pow( 2, game.ghostsEaten )`, incrementar `ghostsEaten`, devolver el fantasma a `GHOST_STARTS[i]` con `dir = 'up'`, `speed` normal, `released = false`, `exiting = false` y `releaseFrame = null`. No quitar vidas ni llamar a `resetPositions()`. Verificar que comer cuatro fantasmas seguidos suma `200 + 400 + 800 + 1600 = 3000` puntos.
8. **`src/js/game.js` (fin del efecto):** al terminar el miedo, llamar a `releaseGhosts( game, frame )` para que los fantasmas devueltos a la pen vuelvan a salir con su ruta forzada. Verificar que un fantasma comido en el frame 150 esté de vuelta en movimiento antes del frame 400.
9. **`src/js/game.js` (reinicio):** en `resetPositions()` restaurar `frightStartFrame = null`, `ghostsEaten = 0` y las píldoras no comidas desde `MAZE` copiando solo sus celdas `4` al `game.grid`. Verificar que tras perder una vida vuelven a existir cuatro píldoras y que el jugador puede volver a activar el efecto.
10. **`src/js/render.js` (píldoras):** en `drawDots()`, dibujar también las celdas con valor `4` como círculos de radio `7` en color blanco, con parpadeo controlado por `frame` (por ejemplo visible cuando `Math.floor( frame / 10 ) % 2 === 0`). `draw()` ya recibe `frame`, así que solo hay que pasarlo a `drawDots()`. Verificar visualmente que las cuatro esquinas parpadean y que las píldoras comidas desaparecen.
11. **`src/js/render.js` (fantasmas asustados):** en `drawGhost()`, aceptar un flag `frightened` y dibujar el cuerpo en azul (`#2121ff`) con ojos blancos y pupilas fijas hacia abajo mientras el efecto esté activo. `draw()` calcula el flag con `isFrightened` (o con el estado expuesto de `game`) y lo pasa para los cuatro fantasmas. Verificar que durante el efecto los cuatro son azules y que al terminar recuperan rojo, rosa, cian y naranja.
12. **Verificación final en navegador:** abrir `src/index.html`, comer cada píldora, comprobar que los fantasmas huyen en azul, que se pueden comer sumando puntos crecientes, que vuelven a salir de la pen y que al perder una vida todo se reinicia.

## Acceptance criteria

- [ ] `src/index.html` carga sin errores en la consola.
- [ ] `MAZE[1][1]`, `MAZE[1][26]`, `MAZE[29][1]` y `MAZE[29][26]` valen `4` y el resto de celdas de `MAZE` no cambiaron respecto a SPEC 02.
- [ ] `createGame().powerPellets === 4` y `createGame().dotsRemaining` no incluye las cuatro esquinas.
- [ ] Comer una píldora pone su celda a `0` y reduce `powerPellets` exactamente en 1.
- [ ] Comer una píldora en el frame 100 fija `frightStartFrame = 100` y reinicia `ghostsEaten = 0`.
- [ ] El efecto sigue activo en el frame 399 y ya no en el 400 si empezó en el 100.
- [ ] Al activarse el efecto, todos los fantasmas liberados invierten su `dir` inmediatamente.
- [ ] Durante el efecto, `decideGhost()` maximiza la distancia a Pac-Man para los cuatro `kind`, sin usar sus reglas de caza.
- [ ] Durante el efecto, los fantasmas se mueven a `0.075` celdas/frame y al terminar recuperan `0.15` (Blinky) o `0.1` (los demás).
- [ ] Chocar con un fantasma asustado no quita vidas y suma `200`, `400`, `800` y `1600` puntos en orden.
- [ ] Un fantasma comido vuelve a su celda de `GHOST_STARTS`, con `released: false`, `exiting: false` y `releaseFrame: null`.
- [ ] Tras terminar el efecto, los fantasmas comidos vuelven a salir de la pen por la ruta de SPEC 02.
- [ ] Chocar con un fantasma no asustado sigue quitando una vida y llamando a `resetPositions()`.
- [ ] Tras perder una vida, `powerPellets === 4`, `frightStartFrame === null` y `ghostsEaten === 0`.
- [ ] Las cuatro píldoras se dibujan en las esquinas como círculos grandes que parpadean con `frame`.
- [ ] Los fantasmas se dibujan en azul mientras estén asustados y recuperan sus colores de SPEC 01 al terminar.
- [ ] `update()` no llama a `performance.now()` ni a `Date.now()`.

## Decisions

- **Yes:** marcar las píldoras con `o` en `MAZE_STR` y parsearlas como `4`. Mantiene la fuente de verdad del tablero en `maze.js` y evita una lista de coordenadas duplicada que pudiera desincronizarse del mapa.
- **Yes:** usar las celdas `(1,1)`, `(26,1)`, `(1,29)` y `(26,29)`. Son transitables y son las esquinas reales del laberinto de SPEC 01; no se inventa ninguna celda nueva.
- **Yes:** `game.powerPellets` separado de `game.dotsRemaining`. Comer una píldora no debe contarse como dot ni alterar la condición de victoria actual.
- **Yes:** `FRIGHT_FRAMES = 300` medido con el `frame` global. Coherente con `RELEASE_FRAMES` y `EXIT_TIMEOUT_FRAMES`; determinista y sin reloj.
- **Yes:** `FRIGHT_GHOST_SPEED = 0.075`, la mitad de `0.1`. Los fantasmas asustados son lentos y el jugador puede aprovechar el efecto sin velocidades nuevas por personalidad.
- **Yes:** invertir la dirección al activarse y usar huida por Manhattan mientras dure. Es el comportamiento clásico y reutiliza `OPPOSITE`, `chooseByTarget` y el filtro de callejones ya existentes.
- **Yes:** puntaje duplicado `200/400/800/1600` con `ghostsEaten` reiniciado por píldora. Define un único contador y evita estado por fantasma para los puntos.
- **Yes:** devolver al fantasma comido a la pen con `released: false` y dejar que `releaseGhosts()` lo reintroduzca al terminar el efecto. Reutiliza la ruta forzada de SPEC 02 sin duplicar lógica de salida.
- **Yes:** dibujar el parpadeo con `frame`, no con reloj. Mantiene la coherencia con la animación de la boca de Pac-Man en `drawPacman()`.
- **No:** modo scatter ni alternancia automática de fases. No apareció en los requisitos y merece su propia spec.
- **No:** `performance.now()` ni `Date.now()`. Las specs 01 y 02 ya decidieron usar frames; esta no revierte esa decisión.
- **No:** cambiar la IA de caza de SPEC 01 ni las velocidades normales. El miedo se implementa como un estado temporal encima de las reglas existentes.
- **No:** persistencia de puntaje ni sonido. Fuera de alcance.

## Risks

| Risk                                                            | Mitigation                                                                                                                                                                    |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cambiar `.` por `o` reduce el total de dots                     | `createGame()` cuenta `2` y `4` por separado; las esquinas dejan de sumar a `dotsRemaining` por diseño y `powerPellets` las controla.                                         |
| Un fantasma asustado se come en la pen justo al reaparecer      | Los fantasmas devueltos quedan con `released: false` y no se mueven; `update()` solo procesa comida si el fantasma está asustado y **liberado**.                              |
| La inversión de dirección saca al fantasma de la ruta de salida | Se invierte `dir` aunque esté `exiting`; `exitGhost()` vuelve a forzar `up`/lateral en la siguiente alineación, así que la salida se autocorrige.                             |
| Reiniciar el efecto con otra píldora deja un fantasma en la pen | `activateFright()` reinicia `frightStartFrame` y `ghostsEaten`; los fantasmas ya comidos siguen con `released: false` y `releaseGhosts()` los devuelve al terminar.           |
| El efecto termina justo cuando Pac-Man choca con un fantasma    | `update()` calcula el estado una vez por frame antes de las colisiones; la decisión es determinista para ese frame.                                                           |
| A 120 fps los 300 frames duran 2,5 s                            | Se documenta que el diseño usa frames, no segundos reales, igual que `RELEASE_FRAMES`.                                                                                        |
| `frame` sigue creciendo durante overlays                        | `update()` solo corre en estado `playing`; al perder una vida `resetPositions()` pone `frightStartFrame = null`, así que el contador siempre es relativo a la partida activa. |

## What is **not** in this spec

- Modo scatter ni alternancia entre modos.
- Sonido, música ni animaciones nuevas de Pac-Man.
- Puntaje persistente ni records.
- Cambios al laberinto más allá de los cuatro caracteres `o`.
- Cambios a la IA de caza, a las velocidades normales ni a los tiempos de liberación de SPEC 01 y SPEC 02.
- Niveles nuevos, fantasmas adicionales ni colisiones entre fantasmas.

Cada uno de esos puntos, si se implementa, va en su propia spec.
