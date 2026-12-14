import { render } from 'preact';
import '../lib/base.css';
import './admin.css';
import { Admin } from './Admin.tsx';

render(<Admin />, document.getElementById('app')!);
