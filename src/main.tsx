import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startMarket } from './market/feed';
import { startEngine } from './engine/store';
import './styles.css';

startEngine();
startMarket();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
