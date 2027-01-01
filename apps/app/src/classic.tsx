import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';
import './styles.css';

// The layout before 3.0, kept at /classic/ on the same saved sessions. It has no
// service worker of its own: the main app's covers it.
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
