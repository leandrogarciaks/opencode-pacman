# SPEC 01 — Cuatro fantasmas con personalidades distintas

> **Status:** Implementado
> **Depends on:** Ninguna
> **Date:** 2026-12-03
> **Objective:** Ampliar el juego a cuatro fantasmas con comportamientos distintos, uno de los cuales persigue agresivamente a Pac-Man, y liberarlos de la pen cada 90 frames.

## Why this spec exists

El juego actual solo tiene dos fantasmas (`hunter` y `random`) con dos comportamientos. El objetivo es acercarse al Pac-Man clásico: cuatro personalidades reconocibles, identificables por color, con una salida escalonada de la pen que aumente la dificultad de forma predecible.

## Scope

**In:**

- Cuatro fantasmas con identidades fijas: Blinky, Pinky, Inky y Clyde.
- Cuatro estrategias de decisión distintas, aplicadas solo cuando el fantasma está alineado a la rejilla.
- Blinky como perseguidor agresivo directo (distancia Manhattan, comportamiento `hunter` actual).
- Pinky (emboscada), Inky (intercepción usando a Blinky como referencia) y Clyde (persecución que se convierte en huida al acercarse).
- Colores por índice coherentes con `GHOST_COLORS` de `src/js/render.js`: rojo, rosa, cian y naranja.
- Los cuatro fantasmas empiezan dentro de la pen y salen en orden fijo cada 90 frames (~1,5 s a 60 fps), reutilizando el contador `frame` de `main.js`.
- Fantasma no liberado: inmóvil en su celda de inicio, sin decidir dirección ni moverse.
- Reinicio de posiciones y conteo al perder una vida o al empezar partida.

**Out of scope (for future specs):**

- Power-ups, fantasmas asustados ni puntos extra por comer fantasmas.
- Modo "scatter" (esquina temporal) alternado con modo "chase".
- Cambios en la velocidad de los fantasmas o en la IA de Pac-Man.
- Sonido, animaciones nuevas, niveles adicionales ni persistencia de puntuación.
- Colisiones especiales entre fantasmas (se ignoran, como hasta ahora).

## Data model

`src/js/maze.js` pasa de dos a cuatro entradas en `GHOST_STARTS`. El orden define el índice usado por `render.js` y el orden de liberación:

```js
const GHOST_STARTS = [
  { x: 13, y: 14, kind: 'blinky' }, // rojo    - perseguidor directo
  { x: 14, y: 14, kind: 'pinky' }, // rosa    - emboscada
  { x: 13, y: 14, kind: 'inky' }, // cian    - intercepción
  { x: 14, y: 14, kind: 'clyde' }, // naranja - persecución/huida
];
```

`src/js/game.js` define `const RELEASE_FRAMES = 90` y enriquece cada fantasma con un flag de liberación. No se añade ningún campo de tiempo al objeto `game`: el contador `frame` de `main.js` es la única fuente.

```js
ghosts: [
  {
    x,
    y,
    dir,
    speed: GHOST_SPEED,
    kind: 'blinky' | 'pinky' | 'inky' | 'clyde',
    released: true | false, // false = inmóvil en la pen
  },
];
```

Convenciones que se mantienen:

- Coordenadas en celdas, origen arriba-izquierda, `x` en `[0,27]`, `y` en `[0,30]`.
- Túnel solo en la fila `TUNNEL_ROW = 14`.
- La puerta (`3`) bloquea a Pac-Man pero no a los fantasmas.
- `MAZE` es pristino; `game.grid` es la copia mutable.
- Velocidad de todos los fantasmas: `GHOST_SPEED = 0.1` celdas/frame.

## Implementation plan

1. **`src/js/maze.js`:** ampliar `GHOST_STARTS` a las cuatro entradas del data model. Comprobar en consola que `GHOST_STARTS.length === 4`.
2. **`src/js/game.js` (datos):** en `createGame()`, crear los cuatro fantasmas con `released: true` solo para el índice 0. En `resetPositions()` restaurar posiciones, direcciones y los flags `released` al estado inicial. Verificar que una partida nueva arranca con 4 fantasmas y solo Blinky activo.
3. **`src/js/game.js` (tiempo y liberación):** definir `const RELEASE_FRAMES = 90` y añadir `releaseGhosts(game, frame)` que calcule `Math.min(4, Math.floor(frame / RELEASE_FRAMES) + 1)` y marque como `released` los fantasmas cuyo índice sea menor a ese número. Llamarla desde `update(game, frame)` antes de mover los fantasmas. Sin llamadas a reloj. Comprobar que en el frame 90 se libera Pinky, en el 180 Inky y en el 270 Clyde.
4. **`src/js/game.js` (IA):** sustituir `decideGhost()` por un despacho por `kind`: `blinky` conserva el Manhattan actual; `pinky` elige la dirección que más acerca a una celda objetivo 4 celdas delante de Pac-Man; `inky` apunta a un objetivo calculado a partir de la posición de Pac-Man y Blinky; `clyde` persigue como Blinky si la distancia a Pac-Man es ≥ 8 celdas y elige la dirección que la aumenta si es < 8. En todos los casos se filtran las direcciones válidas con `canMove()` y se excluye la inversa salvo en callejón sin salida. Los fantasmas con `released === false` se omiten en `moveGhost()`. Verificar en consola que cada `kind` toma decisiones distintas ante la misma posición de Pac-Man.
5. **`src/js/render.js`:** reordenar `GHOST_COLORS` a `[rojo, rosa, cian, naranja]` para que coincida con el orden de `GHOST_STARTS` (Blinky, Pinky, Inky, Clyde). Verificar visualmente los cuatro colores en la pen.
6. **`src/js/main.js`:** pasar el contador existente `frame` a `update(game, frame)` en el bucle. El `frame` sigue incrementándose una vez por `loop()` y también alimenta la animación de la boca de Pac-Man. `startGame()` ya llama a `createGame()`, que reinicia los flags de liberación. Verificar que al perder una vida los tres fantasmas no liberados vuelven a la pen.

## Acceptance criteria

- [ ] `src/index.html` carga sin errores en la consola.
- [ ] `createGame().ghosts.length === 4`.
- [ ] Los cuatro fantasmas tienen `kind` único entre `blinky`, `pinky`, `inky` y `clyde`.
- [ ] Al iniciar, solo Blinky tiene `released === true`; los otros tres están inmóviles en sus celdas de inicio.
- [ ] Con `frame = 89` hay 1 fantasma liberado; con `frame = 90`, 2; con `frame = 180`, 3; con `frame = 270`, 4.
- [ ] `update()` no llama a `performance.now()` ni a `Date.now()`.
- [ ] Tras perder una vida, los tres fantasmas no liberados vuelven a la pen.
- [ ] Blinky elige en cada decisión la dirección válida que minimiza la distancia Manhattan a Pac-Man.
- [ ] Pinky, Inky y Clyde eligen direcciones por reglas distintas de la de Blinky.
- [ ] Clyde huye (maximiza distancia) cuando está a menos de 8 celdas de Pac-Man y persigue cuando está a 8 o más.
- [ ] Los fantasmas siguen sin atravesar muros (`1`) y sí pueden cruzar la puerta (`3`) y el túnel de la fila 14.
- [ ] Los cuatro fantasmas se dibujan en rojo, rosa, cian y naranja, en ese orden.

## Decisions

- **Yes:** nombres clásicos Blinky, Pinky, Inky y Clyde. Son reconocibles y asocian cada personalidad a un nombre.
- **Yes:** `kind` en minúsculas como valor de despacho en `decideGhost()`, sin crear clases ni módulos nuevos. Encaja con el estilo de globals del proyecto.
- **Yes:** `released` como flag booleano por fantasma en lugar de un array separado de índices. Mantiene el estado junto al actor.
- **Yes:** conteo de frames con el `frame` ya existente en `main.js`. Es performante, deterministico, no hace llamadas al reloj por frame y evita estado redundante.
- **Yes:** `RELEASE_FRAMES = 90` (1,5 s a 60 fps) como constante en `game.js`. Un solo número para ajustar la dificultad.
- **Yes:** liberación en orden fijo Blinky → Pinky → Inky → Clyde. La dificultad es predecible para el jugador.
- **Yes:** reutilizar `hunter` como base de Blinky. Ya implementa la persecución agresiva; no se reescribe.
- **Yes:** dos fantasmas comparten celda de inicio (13,14) y dos (14,14). El laberinto original es así y no hay colisión entre fantasmas.
- **No:** `performance.now()` ni `Date.now()`. Quedan descartados a petición del usuario; introducen dependencia temporal innecesaria en un bucle ya basado en frames.
- **No:** velocidades distintas por fantasma. La diferencia debe ser solo la IA.
- **No:** modo scatter, power-ups ni fantasmas asustados. Pertenecen a otra spec.

## Risks

| Risk                                                         | Mitigation                                                                                                                           |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Objetivos de Pinky/Inky caen dentro de un muro               | La búsqueda de dirección solo considera celdas transitables; el objetivo es una referencia, no una celda que el fantasma deba pisar. |
| Inky depende de la posición de Blinky                        | Blinky siempre existe y siempre está liberado; se usa su posición aunque esté en la pen.                                             |
| Clyde cambia de modo justo en el umbral de 8 celdas          | Umbral fijo y documentado; el comportamiento es determinista y verificable en la acceptance criteria.                                |
| La liberación depende de la tasa de refresco                 | En monitores a 120 fps los tiempos reales se reducen a la mitad. Se documenta que el diseño usa frames, no segundos reales.          |
| `frame` sigue creciendo durante los overlays                 | `update()` solo se llama cuando `game.state === 'playing'`; al reanudar, `createGame()` reinicia los flags de liberación.            |
| Reordenar `GHOST_COLORS` cambia el color del `random` actual | Es intencionado: el orden deja de ser arbitrario y pasa a estar ligado a la identidad del fantasma.                                  |

## What is **not** in this spec

- Power-ups, fantasmas asustados ni puntos extra por comer fantasmas.
- Modo scatter ni alternancia automática entre modos.
- Velocidades o rutas distintas por fantasma más allá de la IA descrita.
- Cambios a Pac-Man, al puntaje, a los overlays ni a la persistencia.
- Música, efectos de sonido ni animaciones nuevas.
- Niveles adicionales ni laberintos nuevos.

Cada uno de esos puntos, si se implementa, va en su propia spec.
