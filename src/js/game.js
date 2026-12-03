// game.js
// Estado y reglas. Depende de globals de maze.js: MAZE, TUNNEL_ROW,
// PACMAN_START, GHOST_STARTS.

const DIRS = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};
const OPPOSITE = { left: 'right', right: 'left', up: 'down', down: 'up' };

const PACMAN_SPEED = 0.125; // 1/8 celda/frame -> alinea cada 8 frames
const GHOST_SPEED = 0.1;    // 1/10 celda/frame
const BLINKY_SPEED = 0.15;  // 50% mas rapido: perseguidor directo
const RELEASE_FRAMES = 90;  // 1,5 s a 60 fps entre liberaciones de fantasmas
const EXIT_TIMEOUT_FRAMES = 60; // 1 s a 60 fps para cruzar la puerta tras liberarse

const POWER_PELLET = 4;      // tile de pildora de poder (caracter 'o' en MAZE_STR)
const FRIGHT_FRAMES = 300;   // 5 s a 60 fps de efecto de miedo
const FRIGHT_GHOST_SPEED = 0.075; // mitad de GHOST_SPEED (0.1)
const EAT_GHOST_POINTS = 200; // se duplica por cada fantasma del mismo efecto

// El efecto de miedo se deriva del frame global, no de un reloj ni de un
// flag duplicado en cada fantasma.
function isFrightened( game, frame ) {
  return game.frightStartFrame !== null && frame - game.frightStartFrame < FRIGHT_FRAMES;
}

// Activa (o reinicia) el efecto al comer una pildora. Todos los fantasmas
// liberados invierten direccion de inmediato, aunque esten saliendo de la pen;
// exitGhost() volvera a forzar su ruta en la siguiente alineacion.
function activateFright( game, frame ) {
  game.frightStartFrame = frame;
  game.ghostsEaten = 0;
  game.ghosts.forEach( ( g ) => {
    if ( g.released ) g.dir = OPPOSITE[ g.dir ];
  } );
}

// Crea una partida nueva. Copia MAZE (pristino) a game.grid para poder comer
// dots sin destruir el original, y reiniciar.
function createGame() {
  const grid = MAZE.map( ( row ) => row.slice() );
  // La celda de inicio de Pacman arranca sin dot.
  grid[ PACMAN_START.y ][ PACMAN_START.x ] = 0;

  let dots = 0;
  let powerPellets = 0;
  for ( const row of grid ) for ( const v of row ) {
    if ( v === 2 ) dots++;
    else if ( v === POWER_PELLET ) powerPellets++;
  }

  return {
    state: 'start',
    score: 0,
    lives: 3,
    dotsRemaining: dots,
    powerPellets,
    frightStartFrame: null, // frame en que se comio la ultima pildora; null = inactivo
    ghostsEaten: 0,         // fantasmas comidos en el efecto actual
    grid,
    pacman: {
      x: PACMAN_START.x,
      y: PACMAN_START.y,
      dir: 'left',
      nextDir: null,
      speed: PACMAN_SPEED,
    },
    ghosts: GHOST_STARTS.map( ( g, i ) => ( {
      x: g.x,
      y: g.y,
      dir: 'up',
      speed: i === 0 ? BLINKY_SPEED : GHOST_SPEED,
      kind: g.kind,
      released: i === 0, // solo Blinky arranca activo; los demas esperan en la pen
      exiting: i === 0,  // Blinky arranca ya fuera; los demas salen al liberarse
      releaseFrame: null,
    } ) ),
  };
}

function aligned( v ) {
  return Math.abs( v - Math.round( v ) ) < 1e-3;
}

// Una celda es muro para el actor dado?
//   pacman: bloqueado por pared (1) y puerta (3)
//   ghost:  bloqueado solo por pared (1)
function isWall( grid, x, y, actor ) {
  if ( y < 0 || y >= grid.length ) return true;
  if ( x < 0 || x >= grid[ 0 ].length ) return true;
  const v = grid[ y ][ x ];
  if ( v === 1 ) return true;
  if ( v === 3 && actor === 'pacman' ) return true;
  return false;
}

// Puede el actor avanzar desde (x,y) en la direccion dir?
function canMove( grid, x, y, dir, actor ) {
  const d = DIRS[ dir ];
  if ( !d ) return false;
  const tx = x + d.x;
  const ty = y + d.y;
  // Tunel: salir por un borde en la fila del tunel siempre es valido.
  if ( ty === TUNNEL_ROW && ( tx < 0 || tx >= grid[ 0 ].length ) ) return true;
  return !isWall( grid, tx, ty, actor );
}

function wrapTunnel( a, width ) {
  if ( Math.round( a.y ) === TUNNEL_ROW ) {
    if ( a.x < 0 ) a.x += width;
    else if ( a.x >= width ) a.x -= width;
  }
}

function movePacman( game, frame ) {
  const p = game.pacman;
  const grid = game.grid;
  const width = grid[ 0 ].length;

  if ( aligned( p.x ) && aligned( p.y ) ) {
    p.x = Math.round( p.x );
    p.y = Math.round( p.y );

    // Aplicar giro pendiente si es posible.
    if ( p.nextDir && canMove( grid, p.x, p.y, p.nextDir, 'pacman' ) ) {
      p.dir = p.nextDir;
      p.nextDir = null;
    }
    // Comer dot.
    if ( grid[ p.y ][ p.x ] === 2 ) {
      grid[ p.y ][ p.x ] = 0;
      game.score += 10;
      game.dotsRemaining--;
    }
    // Comer pildora de poder: reinicia el temporizador y el contador de puntos.
    if ( grid[ p.y ][ p.x ] === POWER_PELLET ) {
      grid[ p.y ][ p.x ] = 0;
      game.powerPellets--;
      activateFright( game, frame );
    }
    // Si no puede seguir, se detiene en la celda.
    if ( !canMove( grid, p.x, p.y, p.dir, 'pacman' ) ) return;
  }

  const d = DIRS[ p.dir ];
  p.x += d.x * p.speed;
  p.y += d.y * p.speed;
  wrapTunnel( p, width );
}

function manhattan( x, y, tx, ty ) {
  return Math.abs( x - tx ) + Math.abs( y - ty );
}

// Elige la direccion de `choices` que minimiza (o maximiza) la distancia
// Manhattan desde la celda siguiente del fantasma hasta el objetivo.
function chooseByTarget( g, choices, tx, ty, maximize ) {
  let best = choices[ 0 ];
  let bestDist = maximize ? -Infinity : Infinity;
  for ( const dir of choices ) {
    const d = DIRS[ dir ];
    const dist = manhattan( g.x + d.x, g.y + d.y, tx, ty );
    if ( ( maximize && dist > bestDist ) || ( !maximize && dist < bestDist ) ) {
      bestDist = dist;
      best = dir;
    }
  }
  return best;
}

// Celda `steps` celdas delante de Pac-Man en su direccion actual.
function pacmanAhead( p, steps ) {
  const d = DIRS[ p.dir ] || DIRS.left;
  return { x: Math.round( p.x ) + d.x * steps, y: Math.round( p.y ) + d.y * steps };
}

// La celda destino tiene salida que no sea volver por donde se vino?
// Evita que el fantasma entre en un callejon y invierta la marcha cada frame.
function hasExit( grid, x, y, fromDir ) {
  return Object.keys( DIRS ).some(
    ( dir ) => dir !== OPPOSITE[ fromDir ] && canMove( grid, x, y, dir, 'ghost' )
  );
}

function decideGhost( game, g, frame ) {
  const grid = game.grid;
  const p = game.pacman;

  const passable = Object.keys( DIRS ).filter(
    ( dir ) => dir !== OPPOSITE[ g.dir ] && canMove( grid, g.x, g.y, dir, 'ghost' )
  );
  const options = passable.filter( ( dir ) => {
    const d = DIRS[ dir ];
    return hasExit( grid, g.x + d.x, g.y + d.y, dir );
  } );
  // Preferir rutas con salida; si no las hay, usar cualquier celda transitable
  // antes que quedarse mirando un muro. Solo si no hay ninguna se conserva
  // la direccion actual (evita el parpadeo de ojos en callejones reales).
  const choices = options.length ? options : ( passable.length ? passable : [ g.dir ] );

  const px = Math.round( p.x );
  const py = Math.round( p.y );

  // Asustado: huye maximizando la distancia Manhattan, sin importar su
  // personalidad. Mantiene el filtro de callejones y el fallback anteriores.
  if ( isFrightened( game, frame ) ) {
    g.dir = chooseByTarget( g, choices, px, py, true );
    return;
  }

  if ( g.kind === 'blinky' ) {
    // Perseguidor directo: minimiza Manhattan a Pac-Man.
    g.dir = chooseByTarget( g, choices, px, py, false );
  } else if ( g.kind === 'pinky' ) {
    // Emboscada: apunta 4 celdas por delante de Pac-Man.
    const target = pacmanAhead( p, 4 );
    g.dir = chooseByTarget( g, choices, target.x, target.y, false );
  } else if ( g.kind === 'inky' ) {
    // Intercepcion: duplica el vector de Blinky hacia 2 celdas por delante
    // de Pac-Man. Blinky siempre existe (y siempre esta liberado).
    const ahead = pacmanAhead( p, 2 );
    const blinky = game.ghosts.find( ( ghost ) => ghost.kind === 'blinky' ) || g;
    const tx = ahead.x + ( ahead.x - blinky.x );
    const ty = ahead.y + ( ahead.y - blinky.y );
    g.dir = chooseByTarget( g, choices, tx, ty, false );
  } else if ( g.kind === 'clyde' ) {
    // Persigue a distancia, pero huye si esta a menos de 8 celdas.
    const dist = manhattan( g.x, g.y, px, py );
    g.dir = chooseByTarget( g, choices, px, py, dist < 8 );
  } else {
    g.dir = choices[ Math.floor( Math.random() * choices.length ) ];
  }
}

// Mientras sale de la pen, el fantasma sube por la puerta (fila 12) hasta
// la fila 11 y luego se aleja por el pasillo antes de liberar la IA.
function exitGhost( game, g ) {
  const grid = game.grid;
  const x = Math.round( g.x );
  const y = Math.round( g.y );

  if ( aligned( g.x ) && aligned( g.y ) && y <= 11 && ( x <= 10 || x >= 17 ) ) {
    g.exiting = false;
    return;
  }

  g.dir = y > 11 ? 'up' : ( x <= 13.5 ? 'left' : 'right' );
  if ( !canMove( grid, x, y, g.dir, 'ghost' ) ) return;
}

function moveGhost( game, g, frame ) {
  if ( !g.released ) return; // fantasma aun en la pen: inmovil, sin decidir

  const grid = game.grid;
  const width = grid[ 0 ].length;

  // Si tarda demasiado en cruzar, recolocar en la puerta una sola vez.
  if ( g.exiting && g.releaseFrame !== null && g.y > 11 &&
       frame - g.releaseFrame >= EXIT_TIMEOUT_FRAMES ) {
    const index = game.ghosts.indexOf( g );
    g.x = index % 2 === 0 ? 13 : 14;
    g.y = 12;
    g.dir = 'up';
    g.releaseFrame = frame;
  }

  if ( aligned( g.x ) && aligned( g.y ) ) {
    g.x = Math.round( g.x );
    g.y = Math.round( g.y );
    if ( g.exiting ) exitGhost( game, g );
    else decideGhost( game, g, frame );
    if ( !canMove( grid, g.x, g.y, g.dir, 'ghost' ) ) return;
  }

  const d = DIRS[ g.dir ];
  const speed = isFrightened( game, frame ) ? FRIGHT_GHOST_SPEED : g.speed;
  const nx = g.x + d.x * speed;
  const ny = g.y + d.y * speed;
  // Validar la celda destino tambien entre alineaciones: con velocidad
  // fraccionaria (0.15) la IA no se decide cada frame y podia entrar en un muro.
  if ( !canMove( grid, Math.round( nx ), Math.round( ny ), g.dir, 'ghost' ) ) {
    // Volver a la celda de la que viene, no al redondeo mas cercano:
    // desde 11.55 yendo up el redondeo daria 12 (la puerta) en vez de 11.
    const backX = ( d.x < 0 ) ? Math.floor( g.x ) : Math.ceil( g.x );
    const backY = ( d.y < 0 ) ? Math.floor( g.y ) : Math.ceil( g.y );
    g.x = d.x !== 0 ? backX : Math.round( g.x );
    g.y = d.y !== 0 ? backY : Math.round( g.y );
    return;
  }
  g.x = nx;
  g.y = ny;
  wrapTunnel( g, width );
}

function resetPositions( game ) {
  // Restaurar el efecto y las pildoras desde la matriz pristina: solo se
  // copian sus celdas 4, sin tocar dots ni paredes ya comidas/movidas.
  game.frightStartFrame = null;
  game.ghostsEaten = 0;
  let powerPellets = 0;
  for ( let y = 0; y < MAZE.length; y++ ) {
    for ( let x = 0; x < MAZE[ y ].length; x++ ) {
      if ( MAZE[ y ][ x ] === POWER_PELLET ) {
        game.grid[ y ][ x ] = POWER_PELLET;
        powerPellets++;
      }
    }
  }
  game.powerPellets = powerPellets;

  const p = game.pacman;
  p.x = PACMAN_START.x;
  p.y = PACMAN_START.y;
  p.dir = 'left';
  p.nextDir = null;
  game.ghosts.forEach( ( g, i ) => {
    g.x = GHOST_STARTS[ i ].x;
    g.y = GHOST_STARTS[ i ].y;
    g.dir = 'up';
    g.speed = i === 0 ? BLINKY_SPEED : GHOST_SPEED;
    g.released = i === 0;
    g.exiting = i === 0;
    g.releaseFrame = null;
  } );
}

function collides( a, b ) {
  return Math.abs( a.x - b.x ) < 0.5 && Math.abs( a.y - b.y ) < 0.5;
}

// Libera fantasmas de la pen en orden fijo segun el contador de frames.
// frame es la unica fuente de tiempo (lo incrementa main.js); sin reloj.
function releaseGhosts( game, frame ) {
  const releasedCount = Math.min( 4, Math.floor( frame / RELEASE_FRAMES ) + 1 );
  game.ghosts.forEach( ( g, i ) => {
    if ( i < releasedCount && !g.released ) {
      g.released = true;
      g.exiting = true;
      g.releaseFrame = frame;
    }
  } );
}

function update( game, frame ) {
  // Un solo calculo por frame: expira antes de mover y antes de colisiones.
  if ( game.frightStartFrame !== null && !isFrightened( game, frame ) ) {
    game.frightStartFrame = null;
    game.ghostsEaten = 0;
    // Los fantasmas comidos vuelven a la pen por la ruta forzada de SPEC 02.
    releaseGhosts( game, frame );
  }

  releaseGhosts( game, frame );
  movePacman( game, frame );
  game.ghosts.forEach( ( g ) => moveGhost( game, g, frame ) );

  for ( const g of game.ghosts ) {
    if ( !collides( game.pacman, g ) ) continue;

    if ( g.released && isFrightened( game, frame ) ) {
      // Comer fantasma asustado: puntos crecientes y vuelta a la pen, sin
      // quitar vidas. No se comen fantasmas que aun estan en la pen.
      const i = game.ghosts.indexOf( g );
      game.score += EAT_GHOST_POINTS * Math.pow( 2, game.ghostsEaten );
      game.ghostsEaten++;
      g.x = GHOST_STARTS[ i ].x;
      g.y = GHOST_STARTS[ i ].y;
      g.dir = 'up';
      g.speed = i === 0 ? BLINKY_SPEED : GHOST_SPEED;
      g.released = false;
      g.exiting = false;
      g.releaseFrame = null;
      continue;
    }

    game.lives--;
    if ( game.lives <= 0 ) {
      game.state = 'lost';
      return;
    }
    resetPositions( game );
    break;
  }

  if ( game.dotsRemaining <= 0 ) game.state = 'won';
}

window.createGame = createGame;
window.update = update;
window.DIRS = DIRS;
