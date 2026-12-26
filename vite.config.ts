import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// base './' agar jalan di GitHub Pages subpath maupun domain sendiri
export default defineConfig({ plugins:[react()], base:'./' });
