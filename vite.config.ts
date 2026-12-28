import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const projectRoot = dirname(fileURLToPath(import.meta.url))
const threeRoot = resolve(dirname(fileURLToPath(import.meta.resolve('three'))), '..')
const threeLicense = readFileSync(resolve(threeRoot, 'LICENSE'), 'utf8')
const textures = new Map<string, string>()

// Keep the download and the offline game identical. Separate the heavy texture
// data into inert blocks so the HTML parser can paint between network reads.
function streamTextures(header: string, code: string) {
  const maps = [...textures.values()]
  const total = header.length + code.length + maps.reduce((n, src) => n + src.length, 0)
  const chunkSize = 64 * 1024
  let received = header.length
  const blocks: string[] = []
  for (const [i, src] of maps.entries()) {
    for (let j = 0; j < src.length; j += chunkSize) {
      const chunk = src.slice(j, j + chunkSize)
      received += chunk.length
      const progress = Math.floor((100 * received) / total)
      blocks.push(
        '<script type="application/octet-stream" data-texture="' + i + '">' + chunk + '</script>',
        '<script>loadingProgress(' + progress + ')</script>',
      )
    }
  }
  return blocks.join('\n')
}


// The repository's index.html can be either the source shell or a previously
// built single-file game. Everything after the inlined Three.js licence is
// generated output, so strip it and rebuild from the shell before Vite parses
// the entry HTML. This keeps builds idempotent without editing the bundle.
const shellEnd = '<!--\nThe MIT License'
function sourceShell(html: string) {
  // Git checkouts on Windows may use CRLF; normalize before looking for the
  // generated bundle marker so old bundles are always stripped.
  const normalized = html.replace(/\r\n/g, '\n')
  const cut = normalized.indexOf(shellEnd)
  let shell = cut === -1 ? normalized : normalized.slice(0, cut)
  shell = shell.replace(/\s*<script type="module" src="\/src\/main\.ts"><\/script>/g, '')
  // Re-resolve the loading image from its source asset so every build picks
  // up the current src/landing/background.png instead of re-inlining old bytes.
  shell = shell.replace(
    /<img src="data:image\/png;base64,[^"]*" alt="" fetchpriority="high" \/>/,
    '<img src="/src/landing/background.png" alt="" fetchpriority="high" />',
  )
  shell = shell.trimEnd()
  if (shell.includes('</body>')) {
    return shell.replace(
      '</body>',
      '<script type="module" src="/src/main.ts"></script>\n</body>',
    )
  }
  return shell + '\n<script type="module" src="/src/main.ts"></script>\n</body>\n</html>\n'
}

export default defineConfig({
  base: './',
  build: {
    assetsInlineLimit: 4 * 1024 * 1024,
    modulePreload: false,
    chunkSizeWarningLimit: 4096,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  plugins: [
    {
      name: 'source-shell',
      apply: 'build',
      enforce: 'pre',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          return sourceShell(html)
        },
      },
    },
    {
      name: 'publish-root',
      apply: 'build',
      writeBundle(options) {
        const out = options.dir ?? resolve(projectRoot, 'dist')
        const assetsSrc = resolve(projectRoot, 'models')
        if (existsSync(assetsSrc)) {
          cpSync(assetsSrc, resolve(out, 'models'), { recursive: true })
        }
        writeFileSync(resolve(projectRoot, 'index.html'), readFileSync(resolve(out, 'index.html')))
      },
    },
    {
      name: 'stream-textures',
      apply: 'build',
      enforce: 'pre',
      load(id) {
        if (!id.endsWith('.jpg') || !id.includes('/src/textures/')) return
        textures.set(id, 'data:image/jpeg;base64,' + readFileSync(id, 'base64'))
        const index = [...textures.keys()].indexOf(id)
        return (
          'export default Array.from(document.querySelectorAll(\'[data-texture="' +
          index +
          '"]\'), t => t.textContent).join("")'
        )
      },
    },
    {
      name: 'inline-scene',
      enforce: 'post',
      generateBundle(_opts, files) {
        const html = files['index.html']
        if (html.type !== 'asset') this.error('Missing HTML entry')
        const main = Object.values(files).find((file) => file.type === 'chunk' && file.isEntry)
        if (!main || main.type !== 'chunk') this.error('Missing game code')
        const code = main.code.replace(/<\/script/gi, '<\\/script')
        const source = String(html.source)
        // Vite injects the bundled entry into <head> while replacing the source
        // module. Remove the injected tag and its surrounding whitespace so
        // rebuilding an already-published single-file game stays byte-stable.
        const shell = source.replace(/\s*<script type="module"[^>]* src="[^"]+"><\/script>/, '')
        if (shell === source || !shell.includes('</body>') || !textures.size)
          this.error('Cannot embed the scene')
        const body = [
          '<!--\n' + threeLicense + '-->',
          streamTextures(shell, code),
          '<script type="module">' + code + '</script>',
          '</body>',
        ]
        html.source = shell.replace('</body>', () => body.join('\n'))
        delete files[main.fileName]
      },
    },
  ],
})
