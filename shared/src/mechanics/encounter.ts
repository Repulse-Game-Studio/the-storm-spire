import { angleDiffDeg, distanceXZ, forwardFromYawDeg, vec3, yawDegTowards } from '../math'
import type { Platform } from '../platform'
import type { Action, EntityId, HudActions, HudModel, Vec3 } from '../types'
import { World, worldCentre } from '../world'
import { BossBrain, type BossEvent } from './boss'
import { BossView } from './boss-view'
import { FightFlow, type FightPhase } from './fight'
import { PlayerCombat, type HitResult } from './player-combat'
import { dodgeTarget, knockbackVelocity, VelocityTracker } from './player-motion'
import { PlayerEmoteView } from './player-view'
import { shapeContains } from './shapes'
import { Telegraphs, type TelegraphShape } from './telegraph'
import { TUNING } from './tuning'

const STATUS_SEC = 0.8
const STATUS_TEXT: Partial<Record<HitResult, string>> = { blocked: 'BLOCKED', 'guard-break': 'GUARD BREAK', dodged: 'DODGED' }
const BANNERS: Partial<Record<FightPhase, string>> = {
  intro: TUNING.boss.name,
  enrage: 'THE HARBINGER IS ENRAGED',
  victory: 'VICTORY',
  defeat: 'DEFEATED',
  timeout: 'OUT OF TIME'
}
const RESULT_TITLES: Partial<Record<FightPhase, string>> = { victory: 'Victory', defeat: 'Defeated', timeout: 'Out of time' }
const CONTROLS = 'Click: attack (3-hit combo) · Hold E: block · F: dodge'

/**
 * The Harbinger fight: wires input → rules → views → HUD. The rules live in
 * fight.ts, player-combat.ts and boss.ts; this file only connects them.
 */
export function startEncounter(p: Platform, hud: HudModel, actions: HudActions) {
  const centre = worldCentre()
  const flow = new FightFlow()
  const player = new PlayerCombat()
  const boss = new BossBrain(centre, yawDegTowards(centre, World.spawn.position))
  const bossView = new BossView(p, boss)
  const telegraphs = new Telegraphs(p)
  const stone = spawnStartStone(p)
  const motion = new VelocityTracker()
  const emotes = new PlayerEmoteView(p)
  let status: { text: string; t: number } | null = null
  let movementLocked = false

  function lockMovement(locked: boolean) {
    if (locked === movementLocked) return
    movementLocked = locked
    p.setMovementLocked(locked)
  }

  function begin() {
    if (flow.inFight) return
    player.reset()
    boss.reset()
    telegraphs.clear()
    bossView.reset()
    emotes.reset()
    status = null
    flow.start()
    boss.startIntro()
    stone.hide()
  }

  actions.retry = begin
  stone.show('Challenge the Harbinger', begin)

  function onBossEvents(events: BossEvent[], pos: Vec3 | null, yaw: number | null) {
    for (const e of events) {
      if (e.type === 'cancel') telegraphs.clear()
      else if (e.type === 'windup') telegraphs.show(e.shape as TelegraphShape, e.duration)
      else {
        telegraphs.impact()
        if (pos && (e.global || shapeContains(e.shape, pos))) {
          const result = player.takeHit(e.hit, pos, yaw ?? 0)
          emotes.hit(result, e.hit.heavy, player.dead)
          const push = player.dead ? null : knockbackVelocity(result, e.hit, pos, yaw ?? 0)
          if (push) p.pushPlayer(push)
          const text = STATUS_TEXT[result]
          if (text) status = { text, t: 0 }
          if (player.dead) flow.playerDied()
        }
        if (e.attack === 'enrage') flow.enrageDone()
      }
    }
  }

  /** Does a swing from `pos` facing `yaw` reach the boss's body? */
  function bossInReach(pos: Vec3, yaw: number) {
    const a = TUNING.player.attack
    const toBoss = yawDegTowards(pos, boss.position)
    return distanceXZ(pos, boss.position) - TUNING.boss.radius <= a.reach && Math.abs(angleDiffDeg(yaw, toBoss)) <= a.halfAngleDeg
  }

  p.addSystem((dt) => {
    const pos = p.getPlayerPosition()
    const yaw = p.getPlayerYaw()
    const wasFinished = flow.finished
    motion.update(pos, dt)

    for (const e of flow.update(dt)) {
      if (e.type === 'combat-start') boss.beginCombat()
      else onBossEvents(boss.enrage(), pos, yaw)
    }

    if (flow.phase === 'combat' || flow.phase === 'enrage') {
      const input = { attack: p.actionPressed('pointer'), block: p.actionDown('primary'), dodge: p.actionPressed('secondary') }
      for (const e of player.update(dt, input)) {
        if (e.type === 'attack-start') {
          emotes.attack(e.comboIndex)
          continue
        }
        if (e.type === 'dodge') {
          emotes.dodge()
          if (pos) p.movePlayerTo(dodgeTarget(pos, motion.velocity, yaw ?? 0, { center: boss.position, radius: TUNING.boss.radius }), TUNING.player.dodge.durationSec)
          continue
        }
        if (!pos || yaw === null || !boss.vulnerable || !bossInReach(pos, yaw)) continue
        const f = forwardFromYawDeg(yawDegTowards(boss.position, pos))
        const r = TUNING.boss.radius
        bossView.hit(vec3(boss.position.x + f.x * r, TUNING.boss.height * 0.4, boss.position.z + f.z * r), boss)
        if (boss.takeDamage(e.damage)) {
          telegraphs.clear()
          flow.bossDied()
        }
      }
    }

    if (flow.inFight || !boss.alive) onBossEvents(boss.update(dt, pos), pos, yaw)

    if (flow.finished && !wasFinished) {
      boss.halt()
      if (!player.dead) emotes.reset()
      telegraphs.clear()
      stone.show('Retry the fight', begin)
    }

    telegraphs.update(dt)
    bossView.update(dt, boss)
    emotes.update(dt, flow.inFight && player.blocking)
    if (status && (status.t += dt) >= STATUS_SEC) status = null

    writeHud(hud, flow, player, boss, status?.text ?? null, pos, yaw, p)

    // Locked mid-roll, while staggered, and while dead until the results show.
    lockMovement(flow.inFight ? player.movementLocked : player.dead && hud.results === null)
  })
}

function writeHud(
  hud: HudModel,
  flow: FightFlow,
  player: PlayerCombat,
  boss: BossBrain,
  status: string | null,
  pos: Vec3 | null,
  yaw: number | null,
  p: Platform
) {
  const showBars = flow.phase !== 'lobby'
  hud.boss = showBars ? { name: TUNING.boss.name, hp: boss.hp, maxHp: TUNING.boss.hp } : null
  hud.clock = showBars ? { seconds: flow.clock, warning: flow.clock <= TUNING.fight.clockWarningSec } : null
  hud.player = showBars
    ? {
        hp: player.hp,
        maxHp: TUNING.player.hp,
        stamina: player.stamina,
        maxStamina: TUNING.player.stamina,
        status: status ?? (player.dead ? null : player.staggered ? 'STAGGERED' : player.blocking ? 'BLOCKING' : null)
      }
    : null
  hud.banner = BANNERS[flow.phase] ?? null
  hud.hint = flow.phase === 'lobby' ? 'Click the glowing stone to challenge the Harbinger' : flow.inFight ? CONTROLS : null

  const resultTitle = RESULT_TITLES[flow.phase]
  hud.results =
    resultTitle && flow.phaseTime >= TUNING.fight.resultDelaySec
      ? {
          title: resultTitle,
          lines: [`Time: ${formatClock(flow.combatTime)}`, `Harbinger HP left: ${Math.ceil((boss.hp / TUNING.boss.hp) * 100)}%`]
        }
      : null
  if (hud.results) hud.banner = null

  const held = (['pointer', 'primary', 'secondary'] as Action[]).filter((a) => p.actionDown(a))
  hud.lines = [
    pos ? `Position: ${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}` : 'Position: …',
    `Facing: ${yaw === null ? '…' : `${Math.round(yaw)}°`} · Held: ${held.length ? held.join(', ') : '—'}`
  ]
}

/** m:ss, rounding up so the clock reads 0:00 only when time is really up. */
export function formatClock(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** PLACEHOLDER start/retry object near the spawn (the arena art replaces it). */
function spawnStartStone(p: Platform) {
  const spawn = World.spawn.position
  const home = vec3(spawn.x + 3, 0.9, spawn.z + 4)
  const hidden = vec3(home.x, -10, home.z)
  const id: EntityId = p.spawnPrimitive('box', { position: hidden, scale: vec3(0.8, 1.8, 0.8) }, { color: '#2b2230', emissive: '#ff6a2a', emissiveIntensity: 0.6 })
  return {
    show(hoverText: string, cb: () => void) {
      p.setTransform(id, { position: home })
      p.onClick(id, { hoverText, maxDistance: 8 }, cb)
    },
    hide() {
      p.offClick(id)
      p.setTransform(id, { position: hidden })
    }
  }
}
