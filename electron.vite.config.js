import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.js'),
          pisaWorker: resolve(__dirname, 'src/main/ai/pisaWorker.js')
        },
        // onnxruntime-node NÃO pode ser embutido: o dist dele carrega o
        // binding .node via require dinâmico (template string) — tem de
        // ficar externo e resolver de node_modules em runtime.
        external: ['onnxruntime-node', /^onnxruntime-node($|\/.*)/]
      }
    }
  },
  preload: {
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/preload/index.js') }
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: {
      alias: { '@': resolve(__dirname, 'src/renderer/src') }
    },
    assetsInclude: ['**/*.onnx'],
    plugins: [vue()],
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/renderer/index.html') }
      }
    }
  }
})
