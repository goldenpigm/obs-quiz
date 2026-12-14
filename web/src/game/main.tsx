import { render } from 'preact';
import '../lib/base.css';
import { keepScreenOn } from '../lib/wakelock.ts';
import './game.css';
import { Game } from './Game.tsx';

keepScreenOn();
render(<Game />, document.getElementById('app')!);
