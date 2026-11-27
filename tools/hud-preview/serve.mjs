// HUD preview server: `npm run hud:preview` (port 5180, or --port N). Bundles tools/hud-preview/main.ts with the
// real platforms/dcl/src/ui.tsx and hud/*, swapping the SDK and the game modules the HUD reads for the shims in
// tools/hud-preview/shim/ (it rebuilds on every page load, so HUD edits show on refresh). Serves the repo's
// assets/ui and assets/fonts, and keeps review comments in tools/hud-preview/comments.json.
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { existsSync, readdirSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../..')
const SRC = join(ROOT, 'platforms/dcl/src')
const SHIM = join(HERE, 'shim')
const COMMENTS = join(HERE, 'comments.json')
const require = createRequire(join(ROOT, 'platforms/dcl/package.json'))
const esbuild = require('esbuild')

const argPort = process.argv.indexOf('--port')
const PORT = Number(argPort > 0 ? process.argv[argPort + 1] : process.env.PORT || 5180)

/** Swaps for imports made from the scene's HUD code. */
const SWAP = {
  '@dcl/sdk/react-ecs': join(SHIM, 'react-ecs.ts'),
  '@dcl/sdk/math': join(SHIM, 'math.ts'),
  '@shared': join(SHIM, 'shared.ts')
}
const GAME_SWAP = { stormkit: 'stormkit.ts', guide: 'guide.ts', progression: 'progression.ts', fight: 'fight.ts', companion: 'companion.ts', cinema: 'cinema.ts', 'hud/debug': 'debug.tsx' }

const ts = (p) => (existsSync(p) ? p : existsSync(p + '.ts') ? p + '.ts' : p + '.tsx')

const shimPlugin = {
  name: 'hud-preview-shims',
  setup(b) {
    b.onResolve({ filter: /^@dcl\/sdk\/(react-ecs|math)$|^@shared(\/.*)?$/ }, (a) => {
      if (SWAP[a.path]) return { path: SWAP[a.path] }
      return { path: ts(join(ROOT, 'shared/src', a.path.slice('@shared/'.length))) }
    })
    b.onResolve({ filter: /^\.\.?\// }, (a) => {
      if (!a.importer.startsWith(SRC)) return
      const target = resolve(a.resolveDir, a.path)
      const rel = target.slice(SRC.length + 1).replaceAll('\\', '/') // 'hud/debug' on Windows too
      if (GAME_SWAP[rel]) return { path: join(SHIM, GAME_SWAP[rel]) }
      if (rel === 'hud/art.generated.json') return { path: 'art', namespace: 'hud-art' }
    })
    // The HUD's list of art files, from the repo's assets/ (the scene's copy is generated and gitignored).
    b.onResolve({ filter: /art\.generated\.json$/ }, () => ({ path: 'art', namespace: 'hud-art' }))
    b.onLoad({ filter: /.*/, namespace: 'hud-art' }, () => {
      const files = ['ui', 'fonts'].flatMap((d) => readdirSync(join(ROOT, 'assets', d)).filter((f) => /\.(png|ttf)$/.test(f)).map((f) => `${d}/${f}`))
      return { contents: JSON.stringify({ files }), loader: 'json' }
    })
  }
}

async function bundle(entry = 'main.ts') {
  const r = await esbuild.build({
    entryPoints: [join(HERE, entry)],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2020',
    sourcemap: 'inline',
    jsxFactory: 'ReactEcs.createElement',
    loader: { '.ts': 'ts', '.tsx': 'tsx' },
    plugins: [shimPlugin],
    logLevel: 'silent'
  })
  return r.outputFiles[0].text
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.json': 'application/json' }
const BASE = '/tools/hud-preview/'

const send = (res, code, body, type = 'text/plain') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  res.end(body)
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const path = decodeURIComponent(url.pathname)
  try {
    if (path === '/' || path === '/tools/hud-preview') return res.writeHead(302, { Location: BASE }).end()
    if (path === BASE + 'app.js' || path === BASE + 'icons.js') {
      try {
        return send(res, 200, await bundle(path.endsWith('icons.js') ? 'icons.ts' : 'main.ts'), TYPES['.js'])
      } catch (e) {
        const msg = (e.errors ?? []).map((x) => `${x.location?.file}:${x.location?.line} ${x.text}`).join('\n') || String(e)
        console.error(msg)
        const show = `const p = document.createElement('pre'); p.style.cssText = 'color:#f6a;padding:20px'; p.textContent = ${JSON.stringify('HUD preview build failed:\n' + msg)}; document.body.replaceChildren(p)`
        return send(res, 200, show, TYPES['.js'])
      }
    }
    if (path === BASE + 'api/comments') {
      if (req.method === 'PUT') {
        let body = ''
        for await (const chunk of req) body += chunk
        JSON.parse(body) // refuse anything that isn't JSON
        await writeFile(COMMENTS, body.endsWith('\n') ? body : body + '\n')
        return send(res, 200, 'ok')
      }
      return send(res, 200, existsSync(COMMENTS) ? await readFile(COMMENTS) : '[]', TYPES['.json'])
    }
    // Static: the page, its plates, and the repo's assets/ui and assets/fonts.
    const file = path === BASE ? join(HERE, 'index.html') : path === BASE + 'icons' ? join(HERE, 'icons.html') : normalize(join(ROOT, path))
    const allowed = file.startsWith(HERE + sep) || file.startsWith(join(ROOT, 'assets/ui') + sep) || file.startsWith(join(ROOT, 'assets/fonts') + sep) // sep: '\' on Windows
    if (!allowed || !existsSync(file)) return send(res, 404, 'not found')
    return send(res, 200, await readFile(file), TYPES[extname(file)] ?? 'application/octet-stream')
  } catch (e) {
    console.error(e)
    return send(res, 500, String(e))
  }
}).listen(PORT, '127.0.0.1', () => console.log(`HUD preview: http://127.0.0.1:${PORT}${BASE}`))
