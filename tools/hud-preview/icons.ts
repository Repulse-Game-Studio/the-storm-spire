// The icon sheet page (/tools/hud-preview/icons): every cell of the colour glyph atlas, and each icon mocked at the
// size and on the background it gets in the HUD, with links to the preview state that shows it live.
import { T } from '../../shared/src/spire/tuning'
import { ATLAS, ICON_CELL } from '../../shared/src/spire/uiatlas'

const LIVE = (id: string, label: string) => `<a href="/tools/hud-preview/#${id}" target="_blank">${label}</a>`

/** One atlas cell as a CSS sprite, `size` px square. `old` uses the one-colour white atlas the HUD used to tint. */
function icon(id: string, size: number, opts: { dim?: boolean; old?: boolean } = {}): string {
  const [c, r] = ICON_CELL[id]
  const sheet = opts.old ? 'glyphs' : 'glyphs_c'
  const style = [
    `width:${size}px`,
    `height:${size}px`,
    `background-image:url('/assets/ui/${sheet}.png')`,
    `background-size:${ATLAS.cols * size}px ${ATLAS.rows * size}px`,
    `background-position:${-c * size}px ${-r * size}px`,
    opts.dim ? 'opacity:0.32' : ''
  ]
  return `<i class="ic" style="${style.join(';')}"></i>`
}

const slot = (id: string, dim: boolean) =>
  `<div class="slot">${icon(id, 44, { dim })}<div class="stripe"><i style="width:${dim ? 40 : 100}%;background:${dim ? '#73f2ff' : '#ffe14d'}"></i></div></div>`
const card = (id: string, on: boolean) => `<div class="card${on ? ' on' : ''}">${icon(id, 64)}<b>${T.TALENTS[id as keyof typeof T.TALENTS].name}</b></div>`

type Info = { name: string; kind: string; desc: string; tags: string[]; uses: string[] }

function info(id: string): Info {
  const A = (T.ABILITIES as Record<string, { name: string; key: string; unlock: number; cd: number; desc: string }>)[id]
  const TL = (T.TALENTS as Record<string, { name: string; max: number; desc: string; wisp: boolean }>)[id]
  const use = (stage: string, cap: string) => `<div class="use"><div class="stage">${stage}</div><div class="cap">${cap}</div></div>`
  if (id === 'wisp')
    return {
      name: 'Wisp',
      kind: 'passive',
      desc: 'The companion turret. Always firing; this is its badge.',
      tags: ['passive'],
      uses: [
        use(`<div class="badge">${icon(id, 46)}</div><div class="badge">${icon(id, 46, { dim: true })}</div>`, `Wisp badge, bottom right, 46 px. Dimmed when the wisp is off. ${LIVE('fight-connected', 'live')}`)
      ]
    }
  if (A)
    return {
      name: A.name,
      kind: 'ability',
      desc: A.desc,
      tags: ['ability', `key ${A.key}`, `unlocks at level ${A.unlock}`, `${A.cd} s cooldown`],
      uses: [use(`${slot(id, false)}${slot(id, true)}`, `Ability slot, bottom right, 44 px. Full colour when ready, 32 % on cooldown. ${LIVE('cooldowns', 'live')}`)]
    }
  if (TL)
    return {
      name: TL.name,
      kind: 'talent',
      desc: TL.desc,
      tags: ['talent', TL.wisp ? 'wisp' : 'player', `max rank ${TL.max}`],
      uses: [
        use(`${card(id, false)}${card(id, true)}`, `Level-up card, 64 px. Normal and highlighted. ${LIVE('levelup', 'live')}`),
        use(`${icon(id, 36)}`, `Run summary on the end screens, 36 px, with rank pips under it. ${LIVE('won', 'win')} · ${LIVE('dead', 'death')}`)
      ]
    }
  return { name: id, kind: 'unused', desc: 'Has a cell in the atlas but nothing in the HUD draws it yet. No painted icon: the old vector glyph in gold.', tags: ['not shown in the HUD'], uses: [] }
}

const ids = Object.keys(ICON_CELL)
const sheet = document.getElementById('sheet')!
const rows = document.getElementById('rows')!

sheet.innerHTML = ids
  .map((id) => {
    const i = info(id)
    return `<a class="cell" href="#${id}">${icon(id, 72)}<div>${i.name}</div><small>${i.kind} · ${id}</small></a>`
  })
  .join('')

rows.innerHTML = ids
  .map((id) => {
    const i = info(id)
    return `<section class="row" id="${id}">
      <div class="who">
        <div class="both">${icon(id, 128)}<span class="old" hidden>${icon(id, 64, { old: true })}<br>old</span></div>
        <h3>${i.name}</h3>
        <div class="id">${id} · cell [${ICON_CELL[id].join(', ')}]</div>
        <div style="margin-top:6px">${i.tags.map((t) => `<span class="tag">${t}</span>`).join('')}</div>
        <p>${i.desc}</p>
      </div>
      <div class="uses">${i.uses.join('') || '<div class="cap" style="color:var(--mute)">Not drawn anywhere in the HUD.</div>'}</div>
    </section>`
  })
  .join('')

const toggle = document.getElementById('old') as HTMLInputElement
toggle.onchange = () => document.querySelectorAll<HTMLElement>('.old').forEach((e) => (e.hidden = !toggle.checked))
