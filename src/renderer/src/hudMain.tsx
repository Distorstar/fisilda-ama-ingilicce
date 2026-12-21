import React from 'react';
import ReactDOM from 'react-dom/client';
import { HudApp } from './components/HudApp';
import './styles/fonts.css';
import './styles/hud.css';

ReactDOM.createRoot(document.getElementById('hud-root')!).render(
  <React.StrictMode>
    <HudApp />
  </React.StrictMode>,
);
