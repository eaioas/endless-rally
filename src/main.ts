import '@fontsource/handjet/cyrillic-500.css';
import '@fontsource/handjet/cyrillic-700.css';
import '@fontsource/handjet/latin-500.css';
import '@fontsource/handjet/latin-700.css';
import './style.css';
import { Game } from './game';

const game = new Game(document.getElementById('game')!);
game.begin();

// For checks from the console during development.
if (import.meta.env.DEV) Object.assign(window, { rally: game });
