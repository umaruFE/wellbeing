import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { workbenchCdnAssets } from './dev/workbench-cdn-assets.mjs'
// In development, /api is proxied to Next. Serve only the shared classroom models as Vite modules.
const courseModels = new Map(['course-teaching.mjs', 'course-lesson.mjs'].map(name => [
  name, fileURLToPath(new URL('./api/src/lib/course/' + name, import.meta.url)),
]))
const courseModelId = '\0wellbeing-course/'
const classroomModels = {
  name: 'wellbeing-classroom-models',
  apply: 'serve',
  enforce: 'pre',
  resolveId(source) {
    const name = source.split('/').pop()
    if (source.startsWith('.') && courseModels.has(name)) return courseModelId + name
  },
  load(id) {
    if (!id.startsWith(courseModelId)) return
    const file = courseModels.get(id.slice(courseModelId.length))
    this.addWatchFile(file)
    return readFileSync(file, 'utf8')
  },
}

export default defineConfig({
  plugins: [
    classroomModels,
    react(),
    workbenchCdnAssets(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      registerType: 'autoUpdate',
      includeAssets: ['star.svg'],
      manifest: {
        name: 'wellbeing',
        short_name: 'wellbeing',
        description: 'wellbeing 课程与绘本创作工作台',
        theme_color: '#7053c1',
        background_color: '#ffffff',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        lang: 'zh-CN',
        icons: [
          { src: '/star.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      injectManifest: {
        rollupFormat: 'iife',
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}', 'assets/{lesson-garden,path-art,path-movement,path-music}-*.jpg'],
        globIgnores: ['workbench-v6/**', 'pose-model/**'],
        // 增大缓存文件上限到 6 MiB（默认 2 MiB 不够用）
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      devOptions: {
        enabled: true,
        type: 'module',
        navigateFallback: '/index.html',
      },
    }),
  ],
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: 'index.html',
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        secure: false,
      },
      '/uploads': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        secure: false,
      },
      '/ai': {
        target: 'https://8afbu10k60e64svm-8188.container.x-gpu.com',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/ai/, ''),
      },
      '/ai-video': {
        target: 'https://8n0vf44x64b58itu-8188.container.x-gpu.com',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path.replace(/^\/ai-video/, ''),
      },
    },
  },
})
