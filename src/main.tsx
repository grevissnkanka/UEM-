import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initPWAInstallCapture} from './lib/pwa';

initPWAInstallCapture();

createRoot(document.getElementById('root')!).render(<App />);
