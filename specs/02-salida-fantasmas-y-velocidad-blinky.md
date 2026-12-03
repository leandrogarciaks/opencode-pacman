# SPEC 02 — Fantasmas sin superposición inicial, salida forzada de la pen y Blinky más rápido

> **Status:** Aprobado
> **Depends on:** SPEC 01
> **Date:** 2026-12-03
> **Objective:** Corregir la superposición inicial de los fantasmas, garantizar que salgan de la pen tras ser liberados y darle a Blinky más velocidad que al resto.

## Why this spec exists

La SPEC 01 dejó dos fantasmas compartiendo celda de inicio (Inky y Clyde en (13,14), Blinky y Pinky en (14,14)) y una salida de la pen que depende solo de la IA: un fantasma recién liberado puede elegir `up` contra la pared de la pen o girar en círculos dentro de ella. Además, Blinky es el perseguidor directo pero se mueve a la misma velocidad que los demás, lo que reduce la presión que debería ejercer sobre Pac-Man.

## Scope

**In:**

- Cuatro posiciones iniciales distintas en `GHOST_STARTS` (`src/js/maze.js`), sin modificar `MAZE`.
- Un estado de "saliendo de la pen" por fantasma, con dirección forzada hacia la puerta (fila 12, columnas 13–14) y luego hacia la fila 11.
- La IA normal (`decideGhost`) se aplica recién cuando el fantasma ha cruzado la puerta.
- Un límite fijo de 60 frames desde la liberación: si no ha cruzado la puerta, se le fuerza la dirección de salida.
- Velocidad de Blinky de `0.15` celdas/frame; los otros tres mantienen `0.1`.
- Reinicio del estado de salida y de las posiciones en `createGame()` y en `resetPositions()`.
- Sin reloj: el contador `frame` de `main.js` sigue siendo la única fuente de tiempo.

**Out of scope (for future specs):**

- Cambiar el laberinto (`MAZE_STR`), el túnel, la puerta ni la geometría de la pen.
- Cambiar la IA de Pinky, Inky ni Clyde, ni sus objetivos.
- Cambiar la velocidad de Pac-Man (`0.125`) ni la de los fantasmas no rojos (`0.1`).
- Modificar el orden de liberación (`RELEASE_FRAMES = 90`) ni el orden de `GHOST_STARTS`.
- Power-ups, fantasmas asustados, modo scatter ni colisiones entre fantasmas.
- Sonido, niveles nuevos ni persistencia.

## Data model

`src/js/maze.js` — `GHOST_STARTS` pasa a cuatro celdas distintas, todas dentro de la pen:

```js
const GHOST_STARTS = [
  { x: 13, y: 14, kind: 'blinky' }, // rojo    - ya fuera de la pen
  { x: 14, y: 13, kind: 'pinky' }, // rosa    - interior pen
  { x: 13, y: 13, kind: 'inky' }, // cian    - interior pen
  { x: 14, y: 15, kind: 'clyde' }, // naranja - interior pen
];
```

El orden de `GHOST_STARTS` se conserva: define índice de color en `render.js` y orden de liberación en `releaseGhosts()`. Blinky sigue siendo el índice 0 y arranca `released: true`.

`src/js/game.js` — constantes nuevas:

```js
const BLINKY_SPEED = 0.15; // celdas/frame, solo Blinky
const EXIT_TIMEOUT_FRAMES = 60; // 1 s a 60 fps desde la liberación
```

Cada fantasma gana un campo de estado de salida:

```js
ghosts: [
  {
    x,
    y,
    dir,
    speed: GHOST_SPEED | BLINKY_SPEED,
    kind: 'blinky' | 'pinky' | 'inky' | 'clyde',
    released: true | false,
    exiting: true | false, // true = camino forzado hacia la puerta
    releaseFrame: null | number, // frame en que se liberó; null si sigue en la pen
  },
];
```

Convenciones que se mantienen:

- Coordenadas en celdas, origen arriba-izquierda, `x` en `[0,27]`, `y` en `[0,30]`.
- Túnel solo en `TUNNEL_ROW = 14`; la puerta (`3`) bloquea a Pac-Man pero no a los fantasmas.
- `MAZE` es pristino; `game.grid` es la copia mutable.

## Implementation plan

1. **`src/js/maze.js`:** sustituir `GHOST_STARTS` por las cuatro entradas del data model. Comprobar en consola que las cuatro posiciones son distintas y que `MAZE` no cambió.
2. **`src/js/game.js` (datos):** añadir `BLINKY_SPEED` y `EXIT_TIMEOUT_FRAMES`. En `createGame()`, asignar `speed: BLINKY_SPEED` a Blinky y `GHOST_SPEED` a los demás, e inicializar `exiting: i === 0` y `releaseFrame: null`. En `resetPositions()` restaurar lo mismo para los cuatro. Verificar que una partida nueva arranca con cuatro celdas distintas y Blinky a `0.15`.
3. **`src/js/game.js` (liberación):** en `releaseGhosts(game, frame)`, al marcar `released = true` por primera vez, poner `exiting = true` y `releaseFrame = frame`. Verificar que en frame 90 Pinky queda `exiting: true` con `releaseFrame: 90` y en frame 89 sigue `false`.
4. **`src/js/game.js` (ruta de salida):** crear `exitGhost(game, g)` que fuerce `dir = 'up'` mientras `g.y > 11` y la celda de arriba sea transitable; si `g.y <= 11`, marcar `exiting = false`. Llamarla desde `moveGhost()` antes de `decideGhost()`: mientras `exiting` sea `true`, se usa la dirección forzada y no se llama a la IA. Verificar que un fantasma liberado en (14,13) llega a la fila 11 en menos de 60 frames sin girar en círculos.
5. **`src/js/game.js` (límite de tiempo):** al inicio de `moveGhost()`, si `released && exiting && frame - releaseFrame >= EXIT_TIMEOUT_FRAMES`, recolocar al fantasma en la celda de salida de la puerta correspondiente a su índice (`x = 13` para índice par, `x = 14` para impar, `y = 12`) y mantener `exiting = true` con `dir = 'up'`. `update()` pasa `frame` a `moveGhost()`. Verificar que ningún fantasma conserva `exiting === true` más allá de 60 frames después de su liberación.
6. **`src/js/game.js` (IA):** `decideGhost()` sigue intacto y solo se ejecuta cuando `exiting === false`. Verificar que Blinky persigue con Manhattan desde el momento en que cruza la puerta y que los demás conservan sus reglas de la SPEC 01.
7. **Verificación final en navegador:** abrir `src/index.html`, iniciar partida y comprobar visualmente que los cuatro fantasmas arrancan separados, que los tres de la pen salen por la puerta en orden y que Blinky alcanza a Pac-Man antes que los otros.

## Acceptance criteria

- [ ] `src/index.html` carga sin errores en la consola.
- [ ] `GHOST_STARTS.length === 4` y las cuatro coordenadas `(x,y)` son distintas entre sí.
- [ ] `MAZE` no se modifica respecto a SPEC 01.
- [ ] `createGame().ghosts[0].speed === 0.15` y los otros tres `speed === 0.1`.
- [ ] Al iniciar, solo Blinky tiene `released === true` y los otros tres están inmóviles en sus celdas de inicio.
- [ ] Ningún par de fantasmas comparte coordenadas `(x,y)` en el frame 0 ni tras `resetPositions()`.
- [ ] Con `frame = 89` sigue habiendo 1 fantasma liberado; con `frame = 90`, 2; con `frame = 180`, 3; con `frame = 270`, 4.
- [ ] Un fantasma recién liberado tiene `exiting === true` y `releaseFrame` igual al frame de su liberación.
- [ ] Mientras `exiting === true`, `decideGhost()` no se llama: la dirección del fantasma es siempre `up` salvo en el límite de tiempo.
- [ ] Ningún fantasma tiene `exiting === true` más de 60 frames después de `releaseFrame`.
- [ ] Todo fantasma liberado llega a la fila 11 o menos (cruza la puerta de la fila 12) antes de que venza `EXIT_TIMEOUT_FRAMES`.
- [ ] Una vez cruzada la puerta, cada fantasma aplica su IA de la SPEC 01 según su `kind`.
- [ ] Blinky arranca en (13,14) y su `exiting` se vuelve `false` al llegar a la fila 11 o menos.
- [ ] Los fantasmas siguen sin atravesar muros (`1`) y sí pueden cruzar la puerta (`3`) y el túnel de la fila 14.
- [ ] `update()` no llama a `performance.now()` ni a `Date.now()`.
- [ ] Tras perder una vida, las posiciones, `released`, `exiting` y `releaseFrame` vuelven a su estado inicial.

## Decisions

- **Yes:** separar los fantasmas editando solo `GHOST_STARTS` en `maze.js`. Mantiene la fuente de verdad de las posiciones iniciales en un solo archivo y no toca el laberinto ni el render.
- **Yes:** dirección forzada `up` hacia la puerta antes de aplicar la IA. Es determinista, barata y evita que un fantasma recién liberado se quede girando dentro de la pen.
- **Yes:** límite de `EXIT_TIMEOUT_FRAMES = 60` con recolocación en la puerta. Garantiza la salida sin depender de que la IA encuentre el hueco, y usa el `frame` ya existente.
- **Yes:** `BLINKY_SPEED = 0.15` celdas/frame (50% más rápido que los otros). Refuerza su rol de perseguidor sin cambiar la velocidad de Pac-Man (`0.125`).
- **Yes:** revertir explícitamente el "No: velocidades distintas por fantasma" de SPEC 01. El nuevo requisito del usuario prevalece; SPEC 01 se deja intacta para conservar el historial y esta spec registra el cambio.
- **Yes:** conservar el orden de `GHOST_STARTS` y el de liberación. Evita reordenar colores en `render.js` y mantiene la dificultad predecible.
- **No:** mover la puerta, agrandar la pen ni cambiar `MAZE_STR`. El laberinto es fiel al original y el problema es de estado inicial y de ruta, no de geometría.
- **No:** cambiar la IA de Pinky, Inky ni Clyde. Sus reglas ya están cubiertas por SPEC 01 y esta spec solo afecta a cómo salen de la pen.
- **No:** `performance.now()` ni `Date.now()`. El diseño de SPEC 01 usa frames y esta spec mantiene esa inversión.
- **No:** colisiones entre fantasmas ni fantasmas asustados. Pertenecen a otra spec.

## Risks

| Risk                                                                     | Mitigation                                                                                                                                              |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| La ruta forzada `up` choca con un muro si el fantasma está en (13,15)    | La celda (13,14) y (13,13) son transitables; `exitGhost` verifica `canMove()` antes de forzar y el timeout recoloca en la puerta.                       |
| Recolocar en la puerta puede solapar dos fantasmas con la misma paridad  | La recolocación usa `x = 13` para índice par y `x = 14` para impar, distinto por construcción.                                                          |
| Blinky arranca fuera de la pen y su `exiting` podría activarse por error | `createGame()` y `resetPositions()` fijan `exiting` según `i === 0`, y `releaseGhosts()` no lo reactiva para el índice 0 porque ya está `released`.     |
| A 120 fps los 60 frames duran medio segundo                              | Se documenta que el diseño usa frames, no segundos reales, igual que `RELEASE_FRAMES` en SPEC 01.                                                       |
| El `frame` global sigue creciendo durante overlays                       | `update()` solo corre en estado `playing`; los flags se reinician en `createGame()`, por lo que `releaseFrame` siempre es relativo a la partida activa. |

## What is **not** in this spec

- Cambios al laberinto, la puerta ni el túnel.
- Cambios a la IA de Pinky, Inky ni Clyde.
- Cambios a la velocidad de Pac-Man ni de los fantasmas no rojos.
- Cambios al orden de liberación ni a `RELEASE_FRAMES`.
- Power-ups, fantasmas asustados, modo scatter ni colisiones entre fantasmas.
- Sonido, niveles nuevos, puntaje ni persistencia.

Cada uno de esos puntos, si se implementa, va en su propia spec.
