// Builds every shipped sound from tools/audio.recipes.mjs (npm run audio):
//   assets/sfx/<name>.mp3        sound effects (mono, peak -1 dBFS, leading and trailing silence cut)
//   assets/music/<name>.ogg      music loops (stereo Vorbis; .ogg because .mp3 leaves a gap at the loop point)
//   assets/ambience/<name>.ogg   ambience loops
//   shared/src/spire/audioclips.ts  GENERATED: every clip's length (sfx.ts stops a voice when its clip ends)
//   assets/CREDITS.md            the generated AUDIO block
// Sources download once into tools/.cache/audio/ (git-ignored). ffmpeg comes from the ffmpeg-static dev dependency,
// or set FFMPEG=/path/to/ffmpeg. Pass --offline to use only what is cached.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AMBIENCE, KENNEY_PACKS, LENTIKULA, MUSIC, OGA_PAGES, SFX } from './audio.recipes.mjs'
import { synthesise, wav } from './make-sfx.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = join(ROOT, 'tools/.cache/audio')
const ASSETS = join(ROOT, 'assets')
const OFFLINE = process.argv.includes('--offline')
const FF = process.env.FFMPEG || (await import('ffmpeg-static').then((m) => m.default).catch(() => null)) || 'ffmpeg'

// ---------------- downloads ----------------

/** fetch with a tiny cookie jar (Kenney and itch.io hand out signed links tied to a session). */
class Jar {
  cookies = new Map()
  async get(url, init = {}) {
    if (OFFLINE) throw new Error(`--offline: ${url} is not cached`)
    const headers = { 'User-Agent': 'Mozilla/5.0 (make-audio)', ...(init.headers || {}) }
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ')
    const res = await fetch(url, { ...init, headers, redirect: 'follow' })
    for (const c of res.headers.getSetCookie?.() || []) {
      const [kv] = c.split(';')
      const i = kv.indexOf('=')
      this.cookies.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim())
    }
    if (!res.ok) throw new Error(`${res.status} ${url}`)
    return res
  }
  text = (url, init) => this.get(url, init).then((r) => r.text())
  json = (url, init) => this.get(url, init).then((r) => r.json())
  bytes = (url, init) => this.get(url, init).then(async (r) => Buffer.from(await r.arrayBuffer()))
}
const form = (o) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() })

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))
function unzipInto(zip, dir) {
  mkdirSync(dir, { recursive: true })
  execFileSync('unzip', ['-qo', zip, '-d', dir])
  writeFileSync(join(dir, '.done'), '')
}

async function kenney(pack, file) {
  const dir = join(CACHE, 'kenney', pack)
  if (!existsSync(join(dir, '.done'))) {
    const jar = new Jar()
    const page = `https://kenney.nl/assets/${pack}`
    const id = (await jar.text(page)).match(/data-download-id=['"]([^'"]+)/)?.[1]
    if (!id) throw new Error(`kenney: no download id on ${page}`)
    const { url } = await jar.json(`https://kenney.nl/download-link/${id}`, { headers: { Referer: page } })
    const zip = join(CACHE, 'kenney', `${pack}.zip`)
    mkdirSync(dirname(zip), { recursive: true })
    writeFileSync(zip, await jar.bytes(url))
    unzipInto(zip, dir)
  }
  const path = walk(dir).find((f) => basename(f) === file)
  if (!path) throw new Error(`kenney: ${file} is not in ${pack}`)
  return { path, credit: { what: basename(file, '.ogg'), source: `Kenney ${KENNEY_PACKS[pack] ?? pack}`, url: `https://kenney.nl/assets/${pack}`, author: 'Kenney (kenney.nl)', licence: 'CC0' } }
}

async function freesound(id) {
  const dir = join(CACHE, 'freesound')
  const path = join(dir, `${id}.mp3`)
  const metaPath = join(dir, `${id}.json`)
  if (!existsSync(path) || !existsSync(metaPath)) {
    const jar = new Jar()
    const html = await jar.text(`https://freesound.org/s/${id}/`)
    const preview = html.match(/https:\/\/cdn\.freesound\.org\/previews\/\d+\/[\d_]+-hq\.mp3/)?.[0]
    if (!preview) throw new Error(`freesound ${id}: no preview link`)
    const licence = /creativecommons\.org\/publicdomain\/zero\/1\.0/.test(html) ? 'CC0' : null
    if (!licence) throw new Error(`freesound ${id}: not CC0 any more, pick another sound`)
    const title = (html.match(/<meta property="og:title" content="([^"]+)/)?.[1] || `Sound ${id}`).replace(/ by [^ ]+$/, '')
    const author = html.match(new RegExp(`/people/([^/"]+)/sounds/${id}`))?.[1] || 'unknown'
    mkdirSync(dir, { recursive: true })
    writeFileSync(path, await jar.bytes(preview))
    writeFileSync(metaPath, JSON.stringify({ title, author, licence }))
  }
  const m = JSON.parse(readFileSync(metaPath, 'utf8'))
  return { path, credit: { what: m.title, source: 'Freesound', url: `https://freesound.org/s/${id}/`, author: m.author, licence: m.licence } }
}

async function oga(page, file) {
  const path = join(CACHE, 'oga', page, file)
  const info = OGA_PAGES[page]
  if (!info) throw new Error(`oga: add ${page} to OGA_PAGES`)
  if (!existsSync(path)) {
    const jar = new Jar()
    const html = await jar.text(`https://opengameart.org/content/${page}`)
    const cc0 = /publicdomain\/zero\/1\.0/.test(html)
    if ((info.licence === 'CC0') !== cc0) throw new Error(`oga ${page}: the page's licence no longer matches OGA_PAGES`)
    const links = [...html.matchAll(/https:\/\/opengameart\.org\/sites\/default\/files\/([^"'/<>\s]+)/g)].map((m) => m[0])
    const url = links.find((u) => decodeURIComponent(u.split('/').pop()) === file)
    if (!url) throw new Error(`oga ${page}: no file ${file}`)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, await jar.bytes(url))
  }
  return { path, credit: { what: info.title, source: 'OpenGameArt', url: `https://opengameart.org/content/${page}`, author: info.author, licence: info.licence } }
}

async function lentikula(spec) {
  const [element, n] = spec.split(' ')
  const dir = join(CACHE, 'lentikula')
  if (!existsSync(join(dir, '.done'))) {
    // itch.io's free-download flow: page csrf -> download page -> per-upload signed url.
    const jar = new Jar()
    const csrf = (h) => h.match(/name="csrf_token" value="([^"]+)/)?.[1]
    const page = await jar.text(LENTIKULA.page)
    const { url: dlPage } = await jar.json(`${LENTIKULA.page}/download_url`, form({ csrf_token: csrf(page) }))
    const dl = await jar.text(dlPage)
    const upload = dl.match(/data-upload_id="(\d+)/)?.[1]
    if (!upload) throw new Error('lentikula: itch.io download page changed')
    // A free download needs no key (the signed download-page key is refused here).
    const { url } = await jar.json(`${LENTIKULA.page}/file/${upload}?source=game_download&key=`, form({ csrf_token: csrf(dl) }))
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'pack.zip'), await jar.bytes(url))
    unzipInto(join(dir, 'pack.zip'), dir)
  }
  const want = `${element} Spell Impact ${n}.wav`
  const path = walk(dir).find((f) => basename(f) === want)
  if (!path) throw new Error(`lentikula: no ${want}`)
  return { path, credit: { what: `${element} Spell Impact ${n}`, source: LENTIKULA.title, url: LENTIKULA.page, author: LENTIKULA.author, licence: LENTIKULA.licence } }
}

let synthCache = null
function synth(name) {
  synthCache ??= synthesise(Object.entries(SFX).filter(([, r]) => r.synth).map(([n]) => n))
  const path = join(CACHE, 'synth', `${name}.wav`)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, wav(synthCache.get(name)))
  return { path, credit: null }
}

function source(recipe, name) {
  if (recipe.synth) return synth(name)
  const i = recipe.src.indexOf(':')
  const [kind, rest] = [recipe.src.slice(0, i), recipe.src.slice(i + 1)]
  const j = rest.indexOf('/')
  if (kind === 'kenney') return kenney(rest.slice(0, j), rest.slice(j + 1))
  if (kind === 'oga') return oga(rest.slice(0, j), rest.slice(j + 1))
  if (kind === 'freesound') return freesound(rest)
  if (kind === 'lentikula') return lentikula(rest)
  throw new Error(`unknown source ${recipe.src}`)
}

// ---------------- processing ----------------

function ff(args) {
  const r = spawnSync(FF, ['-hide_banner', '-nostdin', '-y', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 })
  if (r.error) throw new Error(`ffmpeg not found (${FF}): run npm install, or set FFMPEG`)
  if (r.status !== 0) throw new Error(r.stderr.slice(-1500))
  return r.stderr
}
/** Decoded samples at 8 kHz mono, for measuring. */
const pcm = (path) => {
  const raw = execFileSync(FF, ['-hide_banner', '-v', 'error', '-i', path, '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'], { maxBuffer: 1 << 30 })
  return new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4)
}
const seconds = (path) => Math.round((pcm(path).length / 8000) * 100) / 100
function loudestAt(path) {
  const a = pcm(path)
  let at = 0
  for (let i = 1; i < a.length; i++) if (Math.abs(a[i]) > Math.abs(a[at])) at = i
  return at / 8000
}
const peakDb = (path) => parseFloat(ff(['-i', path, '-af', 'volumedetect', '-f', 'null', '-']).match(/max_volume: (-?[\d.]+) dB/)?.[1] ?? '0')
const TRIM_SILENCE = 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-55dB,areverse'

/** Cut and clean one clip into a temporary .wav, then level it and encode it to `out`. */
function encode(inPath, recipe, out, kind) {
  const tmp = join(CACHE, 'tmp.wav')
  const tmp2 = join(CACHE, 'tmp2.wav')
  let trim = recipe.trim
  if (recipe.peak) trim = [Math.max(0, loudestAt(inPath) - 0.12), recipe.peak]
  const cut = trim ? `atrim=start=${trim[0]}:duration=${trim[1]},asetpts=PTS-STARTPTS,` : ''
  const chans = kind === 'sfx' ? 1 : 2
  const soft = recipe.soften ? `lowpass=f=${recipe.soften},` : ''
  ff(['-i', inPath, '-af', `aresample=44100,${cut}${soft}${TRIM_SILENCE}`, '-ac', String(chans), '-c:a', 'pcm_s16le', tmp])
  let src = tmp
  if (recipe.loop) {
    // Crossfade the last `loop` seconds into the first, then drop the first: the end now flows into the start.
    const L = recipe.loop
    ff(['-i', tmp, '-filter_complex', `[0:a]asplit[x][y];[x]atrim=start=${L},asetpts=PTS-STARTPTS[b];[y]atrim=duration=${L},asetpts=PTS-STARTPTS[a];[b][a]acrossfade=d=${L}:c1=tri:c2=tri[o]`, '-map', '[o]', '-c:a', 'pcm_s16le', tmp2])
    src = tmp2
  }
  const len = seconds(src)
  const gain = (-1 - peakDb(src)).toFixed(2)
  const fade = recipe.loop ? '' : `,afade=t=out:st=${Math.max(0, len - (trim ? 0.12 : 0.03)).toFixed(3)}:d=${trim ? 0.12 : 0.03}`
  const codec = kind === 'sfx' ? ['-c:a', 'libmp3lame', '-b:a', '96k'] : ['-c:a', 'libvorbis', '-q:a', kind === 'music' ? '4' : '3']
  mkdirSync(dirname(out), { recursive: true })
  // bitexact + a fixed Ogg serial: the same recipe gives the same bytes, so a rebuild never dirties git.
  const exact = ['-fflags', '+bitexact', '-flags:a', '+bitexact', ...(kind === 'sfx' ? [] : ['-serial_offset', '1'])]
  ff(['-i', src, '-af', `volume=${gain}dB${fade}`, '-ar', '44100', ...codec, ...exact, out])
  rmSync(tmp, { force: true })
  rmSync(tmp2, { force: true })
  return seconds(out)
}

// ---------------- run ----------------

const credits = new Map() // url+what -> {credit, files[]}
const lengths = { sfx: {}, music: {}, ambience: {} }
const groups = [
  ['sfx', SFX, 'mp3'],
  ['music', MUSIC, 'ogg'],
  ['ambience', AMBIENCE, 'ogg']
]
let bytes = 0
for (const [kind, recipes, ext] of groups) {
  const dir = join(ASSETS, kind)
  if (!Object.keys(recipes).length) {
    rmSync(dir, { recursive: true, force: true }) // nothing of this kind ships
    continue
  }
  mkdirSync(dir, { recursive: true })
  const keep = new Set(Object.keys(recipes).map((n) => `${n}.${ext}`))
  for (const f of readdirSync(dir)) if (!keep.has(f)) rmSync(join(dir, f)) // old .wav clips and retired names
  for (const [name, recipe] of Object.entries(recipes)) {
    const { path, credit } = await source(recipe, name)
    const out = join(dir, `${name}.${ext}`)
    lengths[kind][name] = encode(path, recipe, out, kind)
    bytes += statSync(out).size
    const file = `${kind}/${name}.${ext}`
    const key = credit ? `${credit.url}|${credit.what}` : 'synth'
    if (!credits.has(key)) credits.set(key, { credit, files: [] })
    credits.get(key).files.push(file)
    console.log(`assets/${file}`.padEnd(30), `${lengths[kind][name].toFixed(2)} s`.padStart(9), `${(statSync(out).size / 1024).toFixed(0)} KB`.padStart(8), credit ? `${credit.source} · ${credit.what}` : 'synth (make-sfx.mjs)')
  }
}
console.log(`total ${(bytes / 1024 / 1024).toFixed(2)} MB`)

// The clip lengths, for the runtimes.
const obj = (o) => `{\n${Object.entries(o).map(([k, v]) => `  ${k}: ${v}`).join(',\n')}\n}`
writeFileSync(
  join(ROOT, 'shared/src/spire/audioclips.ts'),
  `// GENERATED by tools/make-audio.mjs from tools/audio.recipes.mjs (npm run audio). Do not edit.

/** Length in seconds of every sound effect, assets/sfx/<name>.mp3 (Assets.sfx). */
export const SFX_SECONDS = ${obj(lengths.sfx)} as const
export type SfxName = keyof typeof SFX_SECONDS

/** Length in seconds of every music loop, assets/music/<name>.ogg (Assets.music). */
export const MUSIC_SECONDS = ${obj(lengths.music)} as const
export type MusicName = keyof typeof MUSIC_SECONDS

/** Length in seconds of every ambience loop, assets/ambience/<name>.ogg (Assets.ambience). */
export const AMBIENCE_SECONDS = ${obj(lengths.ambience)} as const
export type AmbienceName = keyof typeof AMBIENCE_SECONDS
`
)

// The credits block.
const creditsPath = join(ASSETS, 'CREDITS.md')
const md = readFileSync(creditsPath, 'utf8')
const rows = [...credits.values()].map(({ credit, files }) => {
  const f = files.map((x) => `\`${x}\``).join(', ')
  if (!credit) return `| ${f} | Synthesised sound effects | Generated by \`tools/make-sfx.mjs\` (no samples) | This project | Own |`
  const what = credit.what.replace(/\|/g, '/')
  return `| ${f} | ${what} | [${credit.source}](${credit.url}) | ${credit.author} | ${credit.licence} |`
})
const block = `<!-- AUDIO:START (generated by tools/make-audio.mjs, do not edit) -->\n${rows.join('\n')}\n<!-- AUDIO:END -->`
let next
if (md.includes('<!-- AUDIO:START')) next = md.replace(/<!-- AUDIO:START[\s\S]*?<!-- AUDIO:END -->/, block)
else {
  const old = md.split('\n').find((l) => l.startsWith('| `sfx/*.wav`'))
  next = old ? md.replace(old, block) : md.replace('<!-- MODELS:START', `${block}\n<!-- MODELS:START`)
}
writeFileSync(creditsPath, next)
console.log('wrote shared/src/spire/audioclips.ts and the AUDIO block of assets/CREDITS.md')
