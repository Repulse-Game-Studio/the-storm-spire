import { hud } from '@shared'

// Web view of the shared HUD model. The Decentraland version is
// platforms/dcl/src/ui.tsx. Keep both showing the same data from `hud`.

const $ = (id: string) => document.getElementById(id)!

let lastHud = ''

export function renderUi(state: { locked: boolean; hoverText: string | null }) {
  const html = `<div class="hud-title">${esc(hud.title)}</div>` + hud.lines.map((l) => `<div>${esc(l)}</div>`).join('')
  if (html !== lastHud) {
    $('hud').innerHTML = html
    lastHud = html
  }

  const hint = $('hint')
  hint.hidden = !hud.hint
  hint.textContent = hud.hint ?? ''

  $('start').hidden = state.locked
  $('crosshair').hidden = !state.locked
  const hover = $('hover')
  hover.hidden = !state.locked || !state.hoverText
  hover.textContent = state.hoverText ? `🖱 ${state.hoverText}` : ''
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
}
