import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// File di `public/` yang di-precache service worker (path URL, sudah di-encode).
const PWA_PRECACHE = [
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon-180.png',
  '/Logo%20sixam.png',
]

const SW_TEMPLATE = fileURLToPath(new URL('./src/sw/sw-template.js', import.meta.url))
const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url))

function replaceOnce(source, marker, value) {
  const parts = source.split(marker)
  if (parts.length !== 2) {
    throw new Error(`sw-template.js harus memuat ${marker} tepat satu kali`)
  }
  return parts.join(value)
}

// Plugin kecil tanpa dependency: saat build, tulis `dist/sw.js` dari template
// dengan BUILD_ID (hash isi bundle + template + file precache) dan daftar precache.
// Di `npm run dev` plugin ini tidak aktif, jadi tidak ada service worker.
function sixamServiceWorker() {
  return {
    name: 'sixam-service-worker',
    apply: 'build',
    enforce: 'post',
    // order 'post': jalan paling akhir, saat index.html dan semua aset sudah ada di bundle.
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const template = readFileSync(SW_TEMPLATE, 'utf8')
        const hash = createHash('sha256')
        hash.update(template)

        for (const fileName of Object.keys(bundle).sort()) {
          const item = bundle[fileName]
          hash.update(fileName)
          hash.update(item.type === 'chunk' ? item.code : item.source)
        }

        for (const url of PWA_PRECACHE) {
          const file = PUBLIC_DIR + decodeURIComponent(url.slice(1))
          if (!existsSync(file)) {
            throw new Error(`File precache PWA tidak ditemukan: public${decodeURIComponent(url)}`)
          }
          hash.update(url)
          hash.update(readFileSync(file))
        }

        const buildId = hash.digest('hex').slice(0, 16)
        let source = replaceOnce(template, '"__SIXAM_BUILD_ID__"', JSON.stringify(buildId))
        source = replaceOnce(source, '"__SIXAM_PRECACHE__"', JSON.stringify(PWA_PRECACHE))

        this.emitFile({ type: 'asset', fileName: 'sw.js', source })
      },
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), sixamServiceWorker()],
})
