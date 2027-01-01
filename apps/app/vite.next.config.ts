import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config.js';

/** The new layout, beside the live app at /next/ and sharing its saved sessions. */
export default mergeConfig(base, defineConfig({
  root: 'next',
  publicDir: false,
  build: { outDir: '../dist/next', emptyOutDir: true },
}));
