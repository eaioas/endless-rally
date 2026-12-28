import '@fontsource/handjet/cyrillic-500.css';
import '@fontsource/handjet/cyrillic-700.css';
import '@fontsource/handjet/latin-500.css';
import '@fontsource/handjet/latin-700.css';
import './styles/index.css';
import { Game } from './game/game';

const game = new Game(document.getElementById('game')!);
game.begin();

// `rally` in the browser console, during development only.
if (import.meta.env.DEV) {
  const { Dev } = await import('./game/dev');
  Object.assign(window, { rally: Object.assign(game, { dev: new Dev(game) }) });
}
