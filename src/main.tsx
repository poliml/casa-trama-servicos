import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { app } from './data/sincronizacao';
import App from './ui/App';
import './styles.css';

// Guarda o app no aparelho para abrir sem internet e atualiza sozinho.
registerSW({ immediate: true });
void app.iniciar();

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
