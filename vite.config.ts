import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Must match the GitHub repository name: https://<user>.github.io/<repository>/ */
const BASE = '/race-app/'

/** After a build, writes sw.js with the list of files to keep for offline use. */
function offline(): Plugin {
  let outDir = ''
  return {
    name: 'offline',
    apply: 'build',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir)
    },
    closeBundle() {
      const template = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8')
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name !== 'sw.js')
        .map((entry) => join(entry.parentPath, entry.name))
        .sort()
      // Any change to any file gives a new version, and so an update.
      const hash = createHash('sha256').update(template)
      for (const file of files) hash.update(file.slice(outDir.length)).update(readFileSync(file))
      const urls = files
        .map((file) => file.slice(outDir.length + 1).replaceAll('\\', '/'))
        .map((file) => (file === 'index.html' ? './' : file))
      writeFileSync(
        join(outDir, 'sw.js'),
        template
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace('__FILES__', JSON.stringify(urls)),
      )
    },
  }
}

/**
 * Moves the stylesheet link below the loading screen. In the <head> it would
 * hold back the first paint, loading screen included, until it had downloaded.
 */
function stylesAfterSplash(): Plugin {
  return {
    name: 'styles-after-splash',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const link = /\n\s*<link rel="stylesheet"[^>]*>/
        const found = html.match(link)?.[0]
        if (!found) throw new Error('No stylesheet link found in index.html')
        return html.replace(link, '').replace('\n    <div id="root">', () => `${found}\n    <div id="root">`)
      },
    },
  }
}

export default defineConfig({
  base: BASE,
  plugins: [react(), stylesAfterSplash(), offline()],
  server: {
    // Only this computer can open the app.
    host: 'localhost',
    // Saved runs belong to one exact address, so never switch port silently.
    port: 5173,
    strictPort: true,
  },
})
