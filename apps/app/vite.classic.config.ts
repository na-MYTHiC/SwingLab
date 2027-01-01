import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config.js';

/** The layout before 3.0, at /classic/, sharing the app's saved sessions. */
export default mergeConfig(base, defineConfig({
  root: 'classic',
  publicDir: false,
  build: { outDir: '../dist/classic', emptyOutDir: true },
}));
