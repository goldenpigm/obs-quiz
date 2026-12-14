import { render } from 'preact';
import '../lib/base.css';
import { keepScreenOn } from '../lib/wakelock.ts';
import './lobby.css';
import { Lobby } from './Lobby.tsx';

keepScreenOn();
render(<Lobby />, document.getElementById('app')!);
