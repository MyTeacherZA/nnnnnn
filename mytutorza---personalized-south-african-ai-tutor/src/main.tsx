import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initPWA} from './services/pwa';
import {installAuthFetch} from './services/auth';

installAuthFetch();
void initPWA();

createRoot(document.getElementById('root')!).render(<App />);
