import { render } from 'preact';
import '../lib/base.css';
import './lobby.css';
import { Lobby } from './Lobby.tsx';

render(<Lobby />, document.getElementById('app')!);
