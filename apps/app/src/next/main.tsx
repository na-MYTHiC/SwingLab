import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';
import '../styles.css';
import './next.css';

// No service worker here. The live app's clears every cache but its own, so a
// second one would fight it; this preview simply needs a connection.
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
