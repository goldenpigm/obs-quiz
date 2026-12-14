import { render } from 'preact';
import '../lib/base.css';
import { keepScreenOn } from '../lib/wakelock.ts';
import './admin.css';
import { Admin } from './Admin.tsx';

keepScreenOn();
render(<Admin />, document.getElementById('app')!);
