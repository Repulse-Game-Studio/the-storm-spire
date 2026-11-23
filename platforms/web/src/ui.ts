import { formatClock, hud, hudActions } from '@shared'

// Web view of the shared HUD model. The Decentraland version is
// platforms/dcl/src/ui.tsx. Keep both showing the same data from `hud`.
// PLACEHOLDER look: the final UI is designed separately; this only has to
// show every field clearly.

const $ = (id: string) => document.getElementById(id)!

let lastFight = ''
let resultsShown = false

$('retry').addEventListener('click', () => hudActions.retry())

export function renderUi(state: { locked: boolean; hoverText: string | null }) {
  const debug = `<div class="hud-title">${esc(hud.title)}</div>` + hud.lines.map((l) => `<div>${esc(l)}</div>`).join('')
  const html = debug + '\u0000' + fightHtml()
  if (html !== lastFight) {
    const [d, f] = html.split('\u0000')
    $('hud').innerHTML = d
    $('fight').innerHTML = f
    lastFight = html
  }

  // Results: free the mouse so the Retry button can be clicked.
  const showResults = hud.results !== null
  if (showResults && !resultsShown && document.pointerLockElement) document.exitPointerLock()
  resultsShown = showResults
  $('results').hidden = !showResults
  if (hud.results) {
    $('results-title').textContent = hud.results.title
    $('results-lines').innerHTML = hud.results.lines.map((l) => `<div>${esc(l)}</div>`).join('')
  }

  $('start').hidden = state.locked || showResults
  $('crosshair').hidden = !state.locked
  const hover = $('hover')
  hover.hidden = !state.locked || !state.hoverText
  hover.textContent = state.hoverText ? `🖱 ${state.hoverText}` : ''
}

function fightHtml() {
  let h = ''
  if (hud.boss) {
    h += `<div class="boss"><div class="boss-name">${esc(hud.boss.name)}</div>${bar(hud.boss.hp, hud.boss.maxHp, 'boss-hp')}</div>`
  }
  if (hud.clock) h += `<div class="clock${hud.clock.warning ? ' warning' : ''}">${formatClock(hud.clock.seconds)}</div>`
  if (hud.player) {
    const pl = hud.player
    h +=
      `<div class="player">` +
      `<div>HP ${Math.ceil(pl.hp)}</div>${bar(pl.hp, pl.maxHp, 'player-hp')}` +
      `<div>Stamina</div>${bar(pl.stamina, pl.maxStamina, 'player-stamina')}` +
      (pl.status ? `<div class="status">${esc(pl.status)}</div>` : '') +
      `</div>`
  }
  if (hud.banner) h += `<div class="banner">${esc(hud.banner)}</div>`
  if (hud.hint) h += `<div class="hint">${esc(hud.hint)}</div>`
  return h
}

function bar(value: number, max: number, cls: string) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return `<div class="bar ${cls}"><div style="width:${pct.toFixed(1)}%"></div></div>`
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
}
