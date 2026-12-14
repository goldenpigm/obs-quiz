import { render } from 'preact';
import '../lib/base.css';
import { keepScreenOn } from '../lib/wakelock.ts';
import './player.css';
import { Player } from './Player.tsx';

keepScreenOn();
render(<Player />, document.getElementById('app')!);
