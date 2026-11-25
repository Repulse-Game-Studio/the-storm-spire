// The HUD preview page: runs the real platforms/dcl/src/ui.tsx (through the DOM shim) over a background plate,
// steps the game state each frame for the picked scenario, and keeps pinned review comments.
import { ReactEcsRenderer, renderInto } from './shim/react-ecs'
import { preload } from './shim/tint'
import { cast } from './shim/stormkit'
import { objectiveState } from './shim/guide'
import { setupUi, uiTick } from '../../platforms/dcl/src/ui'
import { anim } from '../../platforms/dcl/src/hud/theme'
import { castTips } from '../../platforms/dcl/src/hud/boss'
import { preview as scorePreview } from './shim/fight'
import { RANKS } from '../../shared/src/spire/score'
import { resetHud, run, screen, seenWarnings, tickHud, warning } from '../../platforms/dcl/src/state'
import { wispGapFor } from './wisp'
import { T } from '../../shared/src/spire/tuning'
import { Plate, Scenario, SCENARIOS } from './scenarios'
import manifest from '../../platforms/dcl/src/hud/art.generated.json'

const DT = 1 / 60
const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E

// ---------------- Game state reset ----------------

const fresh = {
  run: structuredClone(run),
  screen: structuredClone(screen),
  warning: structuredClone(warning),
  cast: structuredClone(cast),
  objective: structuredClone(objectiveState),
  bar: T.HUD.bossBar
}
function resetAll() {
  Object.assign(run, structuredClone(fresh.run))
  Object.assign(screen, structuredClone(fresh.screen))
  Object.assign(warning, structuredClone(fresh.warning))
  Object.assign(cast, structuredClone(fresh.cast))
  Object.assign(objectiveState, structuredClone(fresh.objective))
  seenWarnings.clear()
  castTips.seen = {}
  castTips.show = false
  castTips.prev = 'off'
  resetHud()
  T.HUD.bossBar = fresh.bar
  // Let the cast slot and the wisp ring forget the last scenario (they keep module memory).
  for (let i = 0; i < 30; i++) uiTick(DT)
  anim.t = 0
  anim.fightT = 0
}

// ---------------- Simulation ----------------

let sc: Scenario = SCENARIOS[0]
let simT = 0 // scenario time the state has been stepped to
let wispAcc = 0
let barOverride: 'split' | 'connected' | '' = ''
/** Header overrides laid over every scenario: the storm phase (index into STORM_PHASES) and the clock's state. */
let stageOverride = -1
let clockOverride: '' | 'normal' | 'last' | 'overload' = ''

function applyOverrides() {
  if (stageOverride >= 0) {
    // The phase, and the boss's HP partway into it (the bar empties and the bolts burn as the stages go by).
    const P = T.STORM_PHASES
    const from = P[stageOverride].hpFrom
    const to = P[stageOverride + 1]?.hpFrom ?? 0
    run.stage = stageOverride
    run.bossHp = T.BOSS_HP * (from - (from - to) * 0.3)
  }
  if (clockOverride === 'normal') {
    run.timeLeft = 192
    run.overload = 0
  } else if (clockOverride === 'last') {
    run.timeLeft = 25
    run.overload = 0
  } else if (clockOverride === 'overload') run.overload = 6
}

function begin() {
  resetAll()
  sc.setup()
  T.HUD.bossBar = barOverride || sc.bar || fresh.bar
  simT = 0
  wispAcc = 0
}

function step() {
  sc.hold?.(simT, DT)
  // The wisp fires at its real rate in a fight (the badge ring).
  if (run.flow === 'fight' && run.wisp) {
    wispAcc += DT
    const gap = wispGapFor()
    if (wispAcc >= gap) {
      wispAcc -= gap
      run.stats.wispShots++
    }
  }
  uiTick(DT)
  tickHud(DT)
  simT += DT
}

/** Bring the state to scenario time `t` (re-running from the start when going back). */
function simulateTo(t: number) {
  if (t < simT - 1e-6) begin()
  while (simT + DT / 2 <= t) step()
}

// ---------------- Clock (page) ----------------

let t = 0
let playing = true
let last = performance.now()

function period() {
  return sc.loop ? sc.loop : 0
}

function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (playing) {
    t += dt
    const p = period()
    if (p && t > p) t = 0
  }
  simulateTo(t)
  applyOverrides()
  renderInto($('hud'))
  updateClockUi()
  requestAnimationFrame(frame)
}

function updateClockUi() {
  const p = period()
  const scrub = $<HTMLInputElement>('scrub')
  if (p) {
    scrub.max = String(p)
    if (document.activeElement !== scrub) scrub.value = String(t)
  }
  scrub.disabled = !p
  $('time').textContent = `${t.toFixed(2)} s${p ? ` / ${p.toFixed(2)}` : ''}`
  $('play').textContent = playing ? 'Pause' : 'Play'
  const want = `#${sc.id}${playing ? '' : `@${t.toFixed(2)}`}`
  if (location.hash !== want) history.replaceState(null, '', want)
}

// ---------------- Plates ----------------

let plateOverride: Plate | 'dark' | 'checker' | '' = ''
function applyPlate() {
  const p = plateOverride || sc.plate
  const bg = $('plate')
  bg.className = ''
  bg.style.backgroundImage = ''
  if (p === 'dark' || p === 'checker') bg.className = p
  else bg.style.backgroundImage = `url("plates/plate-${p}.jpg")`
}

// ---------------- Stage scaling ----------------

let scale = 1
function fit() {
  const wrap = $('stage-wrap')
  const r = wrap.getBoundingClientRect()
  scale = Math.min(r.width / 1920, r.height / 1080)
  const stage = $('stage')
  stage.style.transform = `scale(${scale})`
  stage.style.left = `${(r.width - 1920 * scale) / 2}px`
  stage.style.top = `${(r.height - 1080 * scale) / 2}px`
}

// ---------------- Scenario list ----------------

function pick(id: string, at?: number) {
  sc = SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0]
  begin()
  t = at ?? sc.start ?? 0
  playing = at === undefined
  applyPlate()
  for (const b of document.querySelectorAll<HTMLElement>('#list button')) b.classList.toggle('on', b.dataset.id === sc.id)
  $('note').textContent = sc.note ?? ''
  $('title').textContent = sc.title
  history.replaceState(null, '', `#${sc.id}${at !== undefined ? `@${at}` : ''}`)
  drawPins()
}

function buildList() {
  const list = $('list')
  let group = ''
  for (const s of SCENARIOS) {
    if (s.group !== group) {
      group = s.group
      const h = document.createElement('h3')
      h.textContent = group
      list.appendChild(h)
    }
    const b = document.createElement('button')
    b.dataset.id = s.id
    b.innerHTML = `<span>${s.title}</span><em></em>`
    b.onclick = () => pick(s.id)
    list.appendChild(b)
  }
}

// ---------------- Comments ----------------

type Comment = {
  id: string
  scenario: string
  x: number
  y: number
  t: number
  target: string
  text: string
  author: string
  at: string
  done?: boolean
}

let comments: Comment[] = []
let storage: 'file' | 'browser' = 'browser'
let commentMode = false
const LS = 'hud-preview-comments'

async function loadComments() {
  try {
    const r = await fetch('api/comments')
    if (!r.ok) throw new Error(String(r.status))
    comments = await r.json()
    storage = 'file'
  } catch {
    try {
      comments = JSON.parse(localStorage.getItem(LS) ?? '[]')
    } catch {
      comments = []
    }
    storage = 'browser'
  }
  $('storage').textContent =
    storage === 'file' ? 'Saved to tools/hud-preview/comments.json' : 'Saved in this browser only. Use Export to share.'
  refreshComments()
}

async function saveComments() {
  try {
    localStorage.setItem(LS, JSON.stringify(comments))
  } catch {
    /* private window */
  }
  if (storage === 'file') {
    try {
      await fetch('api/comments', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(comments, null, 2) })
    } catch {
      $('storage').textContent = 'Could not reach the preview server: saved in this browser only.'
    }
  }
  refreshComments()
}

function refreshComments() {
  drawPins()
  drawCommentList()
  for (const b of document.querySelectorAll<HTMLElement>('#list button')) {
    const n = comments.filter((c) => c.scenario === b.dataset.id && !c.done).length
    b.querySelector('em')!.textContent = n ? String(n) : ''
  }
}

function drawPins() {
  const layer = $('pins')
  layer.replaceChildren()
  comments
    .filter((c) => c.scenario === sc.id)
    .forEach((c) => {
      const n = comments.filter((x) => x.scenario === sc.id).indexOf(c) + 1
      const pin = document.createElement('button')
      pin.className = `pin${c.done ? ' done' : ''}`
      pin.style.left = `${c.x}px`
      pin.style.top = `${c.y}px`
      pin.textContent = String(n)
      pin.title = `${c.author}: ${c.text}`
      pin.onclick = (e) => {
        e.stopPropagation()
        focusComment(c.id)
      }
      layer.appendChild(pin)
    })
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)
}

function drawCommentList() {
  const box = $('comments')
  const only = $<HTMLInputElement>('only-here').checked
  const shown = comments.filter((c) => !only || c.scenario === sc.id)
  if (!shown.length) {
    box.innerHTML = `<p class="empty">${only ? 'No comments on this state yet.' : 'No comments yet.'} Press <b>C</b> or the Comment button, then click the HUD.</p>`
    return
  }
  box.innerHTML = ''
  for (const c of shown) {
    const s = SCENARIOS.find((x) => x.id === c.scenario)
    const n = comments.filter((x) => x.scenario === c.scenario).indexOf(c) + 1
    const el = document.createElement('div')
    el.className = `comment${c.done ? ' done' : ''}`
    el.id = `c-${c.id}`
    el.innerHTML = `
      <div class="meta"><span class="num">${n}</span><b>${esc(c.author || 'anon')}</b>
        <a href="#" class="goto">${esc(s?.title ?? c.scenario)}${c.t ? ` @ ${c.t.toFixed(2)} s` : ''}</a></div>
      <div class="target">${esc(c.target || 'background')}</div>
      <div class="text">${esc(c.text)}</div>
      <div class="actions"><button class="done-btn">${c.done ? 'Reopen' : 'Resolve'}</button><button class="del">Delete</button></div>`
    el.querySelector<HTMLElement>('.goto')!.onclick = (e) => {
      e.preventDefault()
      pick(c.scenario, sc.loop ? c.t : undefined)
      focusComment(c.id)
    }
    el.querySelector<HTMLElement>('.done-btn')!.onclick = () => {
      c.done = !c.done
      saveComments()
    }
    el.querySelector<HTMLElement>('.del')!.onclick = () => {
      if (confirm('Delete this comment?')) {
        comments = comments.filter((x) => x !== c)
        saveComments()
      }
    }
    box.appendChild(el)
  }
}

function focusComment(id: string) {
  const el = document.getElementById(`c-${id}`)
  if (!el) return
  el.scrollIntoView({ block: 'nearest' })
  el.classList.add('flash')
  setTimeout(() => el.classList.remove('flash'), 900)
}

/** Building blocks (React-ECS and hud/parts.tsx) left out of a comment's target path. */
const GENERIC = new Set(['Root', 'UiEntity', 'Label', 'Button', 'Txt', 'SlabBox', 'Box', 'Img', 'BarFill', 'Glyph', 'Pip', 'KeyCap', 'CenterRow', 'anon'])

/** The HUD part under a point, e.g. `BossHud > BossRow > Chip "SQUALL"`: the smallest HUD element there, the
 * hud/ components it sits in (outer first), and its text when it's a label. */
function targetAt(cx: number, cy: number): string {
  const hud = $('hud')
  hud.classList.add('probe') // every HUD node takes the hit test for a moment
  const hits = document.elementsFromPoint(cx, cy).filter((h) => h !== hud && hud.contains(h) && h.tagName === 'DIV') as HTMLElement[]
  hud.classList.remove('probe')
  const area = (e: HTMLElement) => {
    const r = e.getBoundingClientRect()
    return r.width * r.height
  }
  // Full-screen layers (the bottom HUD's frame, overlays) aren't a part: a click that only finds them is background.
  const stage = $('stage').getBoundingClientRect()
  const hit = hits.filter((h) => area(h) < stage.width * stage.height * 0.3).sort((a, b) => area(a) - area(b))[0]
  if (!hit) return ''
  const names: string[] = []
  for (let e: HTMLElement | null = hit; e && e !== hud; e = e.parentElement) {
    const chain = e.dataset.comp?.split(' > ') ?? []
    for (const n of chain.reverse()) if (!GENERIC.has(n) && names[0] !== n) names.unshift(n)
  }
  const text = hit.querySelector(':scope > div > span')?.textContent ?? ''
  return `${names.join(' > ')}${text ? ` "${text.slice(0, 40)}"` : ''}`.trim()
}

function setCommentMode(on: boolean) {
  commentMode = on
  ;(window as any).__hudCommentMode = on
  $('stage-wrap').classList.toggle('commenting', on)
  $('comment-btn').classList.toggle('on', on)
}

function openDraft(x: number, y: number, target: string) {
  const d = $('draft')
  d.hidden = false
  const px = Math.min(1920 - 440, x + 24)
  const py = Math.min(1080 - 260, Math.max(0, y - 20))
  d.style.left = `${px}px`
  d.style.top = `${py}px`
  $('draft-target').textContent = target || 'background'
  const ta = $<HTMLTextAreaElement>('draft-text')
  ta.value = ''
  ta.focus()
  const ghost = $('ghost')
  ghost.hidden = false
  ghost.style.left = `${x}px`
  ghost.style.top = `${y}px`
  d.dataset.x = String(x)
  d.dataset.y = String(y)
  d.dataset.target = target
}

function closeDraft() {
  $('draft').hidden = true
  $('ghost').hidden = true
}

function submitDraft() {
  const d = $('draft')
  const text = $<HTMLTextAreaElement>('draft-text').value.trim()
  if (!text) return closeDraft()
  const author = $<HTMLInputElement>('author').value.trim()
  comments.push({
    id: Math.random().toString(36).slice(2, 10),
    scenario: sc.id,
    x: Math.round(Number(d.dataset.x)),
    y: Math.round(Number(d.dataset.y)),
    t: Math.round(t * 100) / 100,
    target: d.dataset.target ?? '',
    text,
    author,
    at: new Date().toISOString()
  })
  closeDraft()
  saveComments()
}

function markdown() {
  const lines = ['# HUD preview comments', '']
  for (const s of SCENARIOS) {
    const cs = comments.filter((c) => c.scenario === s.id)
    if (!cs.length) continue
    lines.push(`## ${s.title} (\`${s.id}\`)`, '')
    cs.forEach((c, i) => {
      const where = `${c.target || 'background'}, x ${c.x} y ${c.y}${s.loop ? `, at ${c.t.toFixed(2)} s` : ''}`
      lines.push(`${i + 1}. ${c.done ? '~~' : ''}**${c.author || 'anon'}** (${where}): ${c.text}${c.done ? '~~ (resolved)' : ''}`)
    })
    lines.push('')
  }
  return lines.join('\n')
}

// ---------------- Wiring ----------------

function wire() {
  $('play').onclick = () => (playing = !playing)
  $('replay').onclick = () => {
    t = 0
    playing = true
  }
  const scrub = $<HTMLInputElement>('scrub')
  scrub.oninput = () => {
    playing = false
    t = Number(scrub.value)
  }
  $<HTMLSelectElement>('plate-sel').onchange = (e) => {
    plateOverride = (e.target as HTMLSelectElement).value as typeof plateOverride
    applyPlate()
  }
  $<HTMLSelectElement>('bar-sel').onchange = (e) => {
    barOverride = (e.target as HTMLSelectElement).value as typeof barOverride
    begin()
  }
  const stageSel = $<HTMLSelectElement>('stage-sel')
  T.STORM_PHASES.forEach((p, i) => stageSel.add(new Option(`${i + 1} ${p.name}`, `${i}`)))
  stageSel.onchange = () => (stageOverride = Number(stageSel.value))
  const rankSel = $<HTMLSelectElement>('rank-sel')
  RANKS.forEach((r, i) => rankSel.add(new Option(`${r.letter} ${r.name}`, `${i}`)))
  rankSel.onchange = () => (scorePreview.rank = Number(rankSel.value))
  $<HTMLSelectElement>('rankart-sel').onchange = (e) => (T.HUD.rankArt = (e.target as HTMLSelectElement).value as typeof T.HUD.rankArt)
  $<HTMLSelectElement>('clock-sel').onchange = (e) => (clockOverride = (e.target as HTMLSelectElement).value as typeof clockOverride)
  $<HTMLSelectElement>('seam-sel').onchange = (e) => {
    T.HUD.seam = (e.target as HTMLSelectElement).value as typeof T.HUD.seam
  }
  $('comment-btn').onclick = () => setCommentMode(!commentMode)
  $('stage-wrap').addEventListener('click', (e) => {
    if (!commentMode || (e.target as HTMLElement).closest('#draft, .pin')) return
    const r = $('stage').getBoundingClientRect()
    const x = (e.clientX - r.left) / scale
    const y = (e.clientY - r.top) / scale
    if (x < 0 || y < 0 || x > 1920 || y > 1080) return
    playing = false
    openDraft(x, y, targetAt(e.clientX, e.clientY))
  })
  $('draft-save').onclick = submitDraft
  $('draft-cancel').onclick = closeDraft
  $('draft-text').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submitDraft()
    if (e.key === 'Escape') closeDraft()
  })
  const author = $<HTMLInputElement>('author')
  try {
    author.value = localStorage.getItem('hud-preview-author') ?? ''
  } catch {
    /* ignore */
  }
  author.onchange = () => {
    try {
      localStorage.setItem('hud-preview-author', author.value)
    } catch {
      /* ignore */
    }
  }
  $('only-here').onchange = drawCommentList
  $('copy-md').onclick = async () => {
    await navigator.clipboard.writeText(markdown())
    $('copy-md').textContent = 'Copied'
    setTimeout(() => ($('copy-md').textContent = 'Copy as Markdown'), 1200)
  }
  $('export').onclick = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(comments, null, 2)], { type: 'application/json' }))
    a.download = 'hud-comments.json'
    a.click()
  }
  $<HTMLInputElement>('import').onchange = async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0]
    if (!f) return
    const incoming = JSON.parse(await f.text()) as Comment[]
    const have = new Set(comments.map((c) => c.id))
    comments.push(...incoming.filter((c) => !have.has(c.id)))
    saveComments()
  }
  document.addEventListener('keydown', (e) => {
    const typing = (e.target as HTMLElement).closest('input, textarea, select')
    if (typing) return
    if (e.key === 'c' || e.key === 'C') setCommentMode(!commentMode)
    else if (e.key === ' ') {
      e.preventDefault()
      playing = !playing
    } else if (e.key === 'Escape') {
      closeDraft()
      setCommentMode(false)
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const i = SCENARIOS.indexOf(sc) + (e.key === 'ArrowDown' ? 1 : -1)
      if (SCENARIOS[i]) pick(SCENARIOS[i].id)
    }
  })
  window.addEventListener('resize', fit)
}

async function main() {
  const files = (manifest as { files: string[] }).files.filter((f) => f.endsWith('.png')).map((f) => `/assets/${f}`)
  await Promise.all([preload(files), document.fonts.ready])
  setupUi()
  if (!ReactEcsRenderer.root) throw new Error('ui.tsx did not register a renderer')
  buildList()
  wire()
  fit()
  // #id, or #id@seconds to open a moment paused (shareable).
  const [id, at] = location.hash.slice(1).split('@')
  pick(id || SCENARIOS[0].id, at ? Number(at) : undefined)
  await loadComments()
  requestAnimationFrame(frame)
}

main()
