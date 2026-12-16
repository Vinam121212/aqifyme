import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://aqifyme.vercel.app',
  devToolbar: { enabled: false },
  vite: { server: { proxy: { '/api': 'http://localhost:8000' } } },
});
