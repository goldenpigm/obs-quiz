import { render } from 'preact';
import '../lib/base.css';
import './game.css';
import { Game } from './Game.tsx';

render(<Game />, document.getElementById('app')!);
