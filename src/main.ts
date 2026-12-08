import './styles.css';
import { GameApp } from './GameApp';

const canvasContainer = document.getElementById('canvas-container');
const hudRoot = document.getElementById('hud-root');
const modalRoot = document.getElementById('modal-root');

if (!canvasContainer || !hudRoot || !modalRoot) {
  throw new Error('Missing required root mount elements in index.html');
}

new GameApp(canvasContainer, hudRoot, modalRoot);
