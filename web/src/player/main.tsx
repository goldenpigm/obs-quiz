import { render } from 'preact';
import '../lib/base.css';
import './player.css';
import { Player } from './Player.tsx';

render(<Player />, document.getElementById('app')!);
