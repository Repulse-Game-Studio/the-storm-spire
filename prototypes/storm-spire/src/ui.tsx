// HUD: timer, Sentinel HP bar with phase ticks, attack warnings, phase / level banners, player HP,
// level + XP bar, the ability bar with cooldowns, a stats panel, the talent picker, hurt/heal flash,
// restart fade, the debug panel, and the win/death screens with run stats and a grade.
import ReactEcs, { Button, Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { climb } from './climb'
import { TIER_NAMES } from './layout'
import { mirrorUnderPlayer, padUnderPlayer } from './level'
import { sentinelColor } from './sentinel'
import {
  debugAttack,
  debugBossHit,
  debugClapPattern,
  debugGustNow,
  debugKill,
  debugLevel,
  debugOverload,
  debugRunes,
  debugStage,
  debugXp,
  fightDebug,
  gradeFor,
  restart,
  retry,
  runScore,
  skipTimer,
  startFight,
  toggleGod
} from './fight'
import { playerChest, playerFeet, polar, tuning } from './lib'
import { airState, debugStomp, getAim } from './player'
import { cdMul, cdTotal, critChance, dmgMul, pickTalent, roman, talentSummary, tonicCap, unlocked } from './progression'
import { bossFrac, maxLevel, run, screen, warning, xpToNext } from './state'
import { sfxState } from './sfx'
import { eyeSeesPlayer } from './stormkit'
import { AbilityId, T } from './tuning'

const fmt = (s: number) => {
  const t = Math.max(0, Math.ceil(s))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}
const pct = (f: number): `${number}%` => `${Math.round(Math.max(0, Math.min(1, f)) * 1000) / 10}%`

const C = {
  panel: Color4.create(0, 0, 0, 0.55),
  barBg: Color4.create(1, 1, 1, 0.12),
  hp: Color4.create(0.9, 0.2, 0.2, 1),
  hpLow: Color4.create(1, 0.45, 0.1, 1),
  xp: Color4.create(0.7, 0.5, 1, 1),
  gold: Color4.create(1, 0.82, 0.35, 1),
  orange: Color4.create(1, 0.55, 0.15, 1),
  cyan: Color4.create(0.45, 0.95, 1, 1),
  dim: Color4.create(1, 1, 1, 0.5),
  ready: Color4.create(0.15, 0.3, 0.5, 0.9),
  cooling: Color4.create(0.12, 0.1, 0.1, 0.85),
  locked: Color4.create(0.08, 0.08, 0.08, 0.6),
  active: Color4.create(0.15, 0.45, 0.55, 0.9)
}
const WARN = { red: Color4.create(1, 0.3, 0.2, 1), orange: C.orange, cyan: C.cyan, gold: C.gold }

let blink = 0
let showDebug = true

function Bar(props: { f: number; color: Color4; width: number; height: number; ticks?: number[] }) {
  return (
    <UiEntity uiTransform={{ width: props.width, height: props.height, margin: { top: 2, bottom: 2 } }} uiBackground={{ color: C.barBg }}>
      <UiEntity uiTransform={{ width: pct(props.f), height: '100%' }} uiBackground={{ color: props.color }} />
      {(props.ticks ?? []).map((t, i) => (
        <UiEntity
          key={i}
          uiTransform={{ positionType: 'absolute', position: { left: pct(t), top: 0 }, width: 2, height: '100%' }}
          uiBackground={{ color: Color4.create(0, 0, 0, 0.8) }}
        />
      ))}
    </UiEntity>
  )
}

// ---------------- Top: timer + the Sentinel ----------------

function BossPanel() {
  const P = T.STORM_PHASES[run.stage]
  const inFight = run.flow !== 'lobby'
  const low = run.timeLeft <= 30 && run.flow === 'fight'
  const ticks = T.STORM_PHASES.slice(1).map((p) => p.hpFrom)
  const overload = run.overload > 0
  const title = 'THE STORMGLASS SENTINEL'
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 10 }, width: '100%', flexDirection: 'column', alignItems: 'center' }}
    >
      <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', padding: 8 }} uiBackground={{ color: C.panel }}>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center' }}>
          <Label
            value={fmt(run.timeLeft)}
            fontSize={34}
            color={low && Math.floor(blink * 2) % 2 === 0 ? Color4.Red() : Color4.White()}
            uiTransform={{ width: 110, height: 42 }}
          />
          <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'flex-start', width: 480 }}>
            <Label
              value={inFight ? `${title} · PHASE ${run.stage + 1} · ${P.name.toUpperCase()} — ${TIER_NAMES[P.tier]}` : title}
              fontSize={16}
              color={C.gold}
              textAlign="middle-left"
              uiTransform={{ width: 480, height: 20 }}
            />
            <Bar f={bossFrac()} color={overload ? C.gold : sentinelColor()} width={480} height={14} ticks={ticks} />
            <Label
              value={
                overload
                  ? `OVERLOAD ${run.overload.toFixed(1)} s · x${T.OVERLOAD_DAMAGE_MUL} damage · stomp the runes!`
                  : `${Math.ceil(run.bossHp)} / ${T.BOSS_HP}${run.stagger > 0 ? '   STAGGERED' : ''}`
              }
              fontSize={12}
              color={overload ? C.gold : C.dim}
              textAlign="middle-left"
              uiTransform={{ width: 480, height: 16 }}
            />
          </UiEntity>
        </UiEntity>
        {screen.statusT > 0 ? <Label value={screen.status} fontSize={14} color={Color4.Yellow()} uiTransform={{ height: 20, width: 600 }} /> : null}
        {run.flow === 'lobby' && screen.statusT <= 0 ? (
          <Label value="Climb to the gate (or press Start). LMB works here: practise aiming at the eye." fontSize={14} color={Color4.Yellow()} uiTransform={{ height: 20, width: 600 }} />
        ) : null}
        {run.god ? <Label value="GOD MODE" fontSize={12} color={Color4.Green()} uiTransform={{ height: 16, width: 200 }} /> : null}
      </UiEntity>
    </UiEntity>
  )
}

// ---------------- Centre: warnings + banners ----------------

function Callouts() {
  const showWarn = warning.t > 0 && warning.text !== '' && run.flow === 'fight' && run.picks.length === 0
  const showBanner = screen.bannerT > 0 && screen.banner !== ''
  if (!showWarn && !showBanner) return null
  const a = Math.min(1, screen.bannerT / 0.5)
  const bc = screen.bannerColor
  const on = Math.floor(blink * 4) % 2 === 0
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: '22%', left: 0 }, width: '100%', flexDirection: 'column', alignItems: 'center' }}>
      {showBanner ? (
        <UiEntity
          uiTransform={{ flexDirection: 'column', alignItems: 'center', padding: 10, margin: { bottom: 8 } }}
          uiBackground={{ color: Color4.create(0, 0, 0, 0.55 * a) }}
        >
          <Label value={screen.banner} fontSize={38} color={Color4.create(bc.r, bc.g, bc.b, a)} uiTransform={{ height: 48, width: 760 }} />
          {screen.bannerSub !== '' ? (
            <Label value={screen.bannerSub} fontSize={17} color={Color4.create(1, 1, 1, a)} uiTransform={{ height: 24, width: 760 }} />
          ) : null}
        </UiEntity>
      ) : null}
      {showWarn ? (
        <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', padding: 6 }} uiBackground={{ color: Color4.create(0, 0, 0, 0.45) }}>
          <Label
            value={warning.countdown ? `${warning.text}  ${warning.t.toFixed(1)}` : warning.text}
            fontSize={28}
            color={on ? WARN[warning.color] : Color4.White()}
            uiTransform={{ height: 36, width: 700 }}
          />
          {warning.sub !== '' ? <Label value={warning.sub} fontSize={15} uiTransform={{ height: 20, width: 700 }} /> : null}
        </UiEntity>
      ) : null}
    </UiEntity>
  )
}

// ---------------- Bottom: HP, level, XP, abilities ----------------

function slotState(id: AbilityId): { bg: Color4; line: string; f: number } {
  const A = T.ABILITIES[id]
  if (!unlocked(id)) return { bg: C.locked, line: `Lv ${A.unlock}`, f: 0 }
  if (id === 'lance' && run.lanceCharge >= 0) {
    const k = Math.min(1, run.lanceCharge / T.LANCE_MAX_CHARGE)
    return { bg: C.active, line: `CHARGE ${Math.round(k * 100)}%`, f: k }
  }
  if (id === 'ward' && run.wardLeft > 0) return { bg: C.active, line: 'UP!', f: 1 }
  const cd = run.cooldowns[id]
  if (id === 'tonic') {
    if (run.tonics <= 0) return { bg: C.cooling, line: `0/${tonicCap()}`, f: 0 }
    if (cd > 0) return { bg: C.cooling, line: `${run.tonics}/${tonicCap()}`, f: cd / cdTotal(id) }
    return { bg: C.ready, line: `${run.tonics}/${tonicCap()}`, f: 0 }
  }
  if (cd > 0) return { bg: C.cooling, line: cd >= 1 ? `${Math.ceil(cd)}` : cd.toFixed(1), f: cd / cdTotal(id) }
  return { bg: C.ready, line: 'READY', f: 0 }
}

function Slot(props: { key?: string | number; id: AbilityId }) {
  const A = T.ABILITIES[props.id]
  const st = slotState(props.id)
  const lockedTxt = !unlocked(props.id)
  return (
    <UiEntity uiTransform={{ width: 86, height: 62, margin: 3, flexDirection: 'column', alignItems: 'center' }} uiBackground={{ color: st.bg }}>
      <Label value={A.key} fontSize={13} color={lockedTxt ? C.dim : C.gold} uiTransform={{ height: 16, width: 86 }} />
      <Label value={A.name} fontSize={11} color={lockedTxt ? C.dim : Color4.White()} uiTransform={{ height: 16, width: 86 }} />
      <Label value={st.line} fontSize={13} color={st.line === 'READY' ? Color4.Green() : Color4.White()} uiTransform={{ height: 18, width: 86 }} />
      <UiEntity uiTransform={{ width: 80, height: 4 }} uiBackground={{ color: C.barBg }}>
        <UiEntity uiTransform={{ width: pct(st.f), height: '100%' }} uiBackground={{ color: C.orange }} />
      </UiEntity>
    </UiEntity>
  )
}

function PlayerPanel() {
  const hpF = run.hp / run.maxHp
  const max = run.level >= maxLevel()
  const hurt = run.iframes > 0 && Math.floor(run.iframes * 10) % 2 === 0
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { bottom: 12 }, width: '100%', flexDirection: 'column', alignItems: 'center' }}
    >
      <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', padding: 8 }} uiBackground={{ color: C.panel }}>
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center' }}>
          <Label value={`Lv ${run.level}`} fontSize={22} color={C.gold} uiTransform={{ width: 70, height: 30 }} />
          <UiEntity uiTransform={{ flexDirection: 'column', width: 520 }}>
            <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', height: 18 }}>
              <Label value={`HP ${Math.ceil(run.hp)}/${run.maxHp}`} fontSize={13} textAlign="middle-left" uiTransform={{ width: 150, height: 18 }} />
              {run.onCharged ? <Label value="CHARGED STONE: slowed" fontSize={13} color={C.orange} uiTransform={{ width: 220, height: 18 }} /> : null}
              {run.wardLeft > 0 ? <Label value="WARD UP" fontSize={13} color={C.cyan} uiTransform={{ width: 120, height: 18 }} /> : null}
            </UiEntity>
            <Bar f={hpF} color={hurt ? Color4.White() : hpF < 0.3 ? C.hpLow : C.hp} width={520} height={14} />
            <Bar f={max ? 1 : run.xp / Math.max(1, xpToNext())} color={C.xp} width={520} height={7} />
            <Label
              value={max ? 'MAX LEVEL' : `XP ${run.xp}/${xpToNext()} to level ${run.level + 1}`}
              fontSize={11}
              color={C.dim}
              textAlign="middle-left"
              uiTransform={{ width: 520, height: 14 }}
            />
          </UiEntity>
        </UiEntity>
        <UiEntity uiTransform={{ flexDirection: 'row' }}>
          {T.ABILITY_ORDER.map((id) => (
            <Slot key={id} id={id} />
          ))}
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}

function StatsPanel() {
  if (run.flow === 'lobby' && run.level === 1) return null
  const lines = [
    `Damage x${dmgMul().toFixed(2)}   Crit ${Math.round(critChance() * 100)} %`,
    `Cooldowns −${Math.round((1 - cdMul()) * 100)} %   Max HP ${run.maxHp}`,
    `Tonics ${run.tonics}/${tonicCap()}${run.talents.secondwind > 0 ? `   Second Wind ${run.secondWindUsed ? 'used' : 'ready'}` : ''}`,
    `Talents: ${talentSummary()}`
  ]
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { bottom: 12, right: 12 }, width: 300, flexDirection: 'column', padding: 8 }}
      uiBackground={{ color: C.panel }}
    >
      <Label value="STATS" fontSize={13} color={C.gold} textAlign="middle-left" uiTransform={{ height: 18, width: 284 }} />
      {lines.map((l, i) => (
        <Label key={i} value={l} fontSize={12} textAlign="middle-left" textWrap="wrap" uiTransform={{ width: 284, minHeight: 18 }} />
      ))}
    </UiEntity>
  )
}

// ---------------- Talent picker ----------------

function Picker() {
  if (run.picks.length === 0) return null
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: Color4.create(0.02, 0.05, 0.12, 0.5) }}
    >
      <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', padding: 16 }} uiBackground={{ color: Color4.create(0, 0, 0, 0.8) }}>
        <Label value={`LEVEL ${run.level}: CHOOSE A TALENT`} fontSize={30} color={C.gold} uiTransform={{ height: 40, width: 720 }} />
        <Label
          value={`Press 1, 2 or 3 (or click). Time is frozen. Auto-pick in ${Math.ceil(run.pickLeft)} s${run.pendingPicks > 1 ? ` · ${run.pendingPicks - 1} more after this` : ''}`}
          fontSize={14}
          color={C.dim}
          uiTransform={{ height: 20, width: 720 }}
        />
        <UiEntity uiTransform={{ flexDirection: 'row', margin: { top: 10 } }}>
          {run.picks.map((id, i) => {
            const D = T.TALENTS[id]
            const have = run.talents[id]
            return (
              <UiEntity
                key={id}
                uiTransform={{ width: 220, height: 170, margin: 8, flexDirection: 'column', alignItems: 'center', padding: 8 }}
                uiBackground={{ color: Color4.create(0.08, 0.17, 0.3, 0.95) }}
                onMouseDown={() => pickTalent(i)}
              >
                <Label value={`[${i + 1}]`} fontSize={20} color={C.gold} uiTransform={{ height: 26, width: 200 }} />
                <Label value={D.name} fontSize={18} uiTransform={{ height: 26, width: 200 }} />
                <Label value={D.desc} fontSize={13} textWrap="wrap" uiTransform={{ width: 200, height: 56 }} />
                <Label value={`Rank ${roman(have + 1)} of ${roman(D.max)}`} fontSize={12} color={C.dim} uiTransform={{ height: 18, width: 200 }} />
                <Button value="Pick" variant="primary" fontSize={14} uiTransform={{ width: 100, height: 26 }} onMouseDown={() => pickTalent(i)} />
              </UiEntity>
            )
          })}
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}

// ---------------- Overlays ----------------

function Overlays() {
  const f = screen.flash > 0 ? screen.flash / T.HURT_FLASH_SECONDS : 0
  const fc = screen.flashColor
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }}>
      {f > 0 ? (
        <UiEntity
          uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }}
          uiBackground={{ color: Color4.create(fc.r, fc.g, fc.b, fc.a * f) }}
        />
      ) : null}
      {screen.fade > 0 ? (
        <UiEntity
          uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }}
          uiBackground={{ color: Color4.create(0, 0, 0, screen.fade) }}
        />
      ) : null}
    </UiEntity>
  )
}

// ---------------- Debug panel ----------------

function Btn(props: { key?: string | number; value: string; onClick: () => void; width?: number; primary?: boolean }) {
  return (
    <Button
      value={props.value}
      variant={props.primary ? 'primary' : 'secondary'}
      fontSize={12}
      uiTransform={{ width: props.width ?? 58, height: 24, margin: 2 }}
      onMouseDown={props.onClick}
    />
  )
}

function Knob(props: { label: string; dec: () => void; inc: () => void }) {
  return (
    <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', height: 28 }}>
      <Label value={props.label} fontSize={13} uiTransform={{ width: 150, height: 24 }} textAlign="middle-left" />
      <Btn value="-" width={38} onClick={props.dec} />
      <Btn value="+" width={38} onClick={props.inc} />
    </UiEntity>
  )
}

const ATTACKS: { label: string; run: () => void }[] = [
  { label: 'Bolts', run: () => debugAttack('bolts') },
  { label: 'Orb', run: () => debugAttack('orb') },
  { label: 'Clap', run: () => debugClapPattern('single') },
  { label: 'Tall clap', run: () => debugClapPattern('tall') },
  { label: 'Sweep', run: () => debugAttack('sweep') },
  { label: 'Shardlings', run: () => debugAttack('shards') },
  { label: 'Gust', run: debugGustNow },
  { label: 'Skyfall', run: () => debugAttack('skyfall') }
]
const AIMS: (typeof run.aim)[] = ['assist', 'lock', 'free']

function Debug() {
  if (!showDebug) {
    return (
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 16, left: 16 } }}>
        <Btn value="Debug" width={70} onClick={() => (showDebug = true)} />
      </UiEntity>
    )
  }
  const f = playerFeet()
  const c = playerChest()
  const p = polar(f)
  const aim = getAim()
  const pad = padUnderPlayer()
  const mirror = mirrorUnderPlayer()
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 16, left: 16 }, width: 270, flexDirection: 'column', padding: 8 }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.5) }}
    >
      <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', height: 24 }}>
        <Label value="DEBUG" fontSize={13} color={Color4.Gray()} uiTransform={{ width: 130, height: 20 }} textAlign="middle-left" />
        <Btn value={run.god ? 'God: ON' : 'God: off'} width={70} primary={run.god} onClick={toggleGod} />
        <Btn value="Hide" width={46} onClick={() => (showDebug = false)} />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Btn value="Start" primary onClick={startFight} />
        <Btn value="Restart" onClick={restart} />
        <Btn value={`To ${fmt(T.DEBUG_SKIP_TO)}`} onClick={skipTimer} />
        <Btn value="Die" width={40} onClick={debugKill} />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
        <Label value="Phase" fontSize={12} uiTransform={{ width: 42, height: 24 }} />
        {T.STORM_PHASES.map((_P, i) => (
          <Btn key={i} value={`P${i + 1}`} width={40} primary={run.stage === i && run.flow === 'fight'} onClick={() => debugStage(i)} />
        ))}
        <Btn value="Overload" width={66} onClick={debugOverload} />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {ATTACKS.map((a) => (
          <Btn key={a.label} value={a.label} width={a.label.length > 7 ? 74 : 58} onClick={a.run} />
        ))}
        <Btn value="Runes" width={58} onClick={debugRunes} />
        <Btn value="Stomp" width={58} onClick={debugStomp} />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Btn value="Boss -10%" width={76} onClick={debugBossHit} />
        <Btn value="+50 XP" width={60} onClick={() => debugXp(50)} />
        <Btn value="Level up" width={70} onClick={debugLevel} />
        <Btn value={run.noCooldowns ? 'No CD: ON' : 'No CD: off'} width={84} primary={run.noCooldowns} onClick={() => (run.noCooldowns = !run.noCooldowns)} />
        <Btn
          value={sfxState.muted ? 'Sound: off' : 'Sound: on'}
          width={84}
          onClick={() => (sfxState.muted = !sfxState.muted)}
        />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Btn value={run.bossIdle ? 'AI: off' : 'AI: on'} width={58} primary={run.bossIdle} onClick={() => (run.bossIdle = !run.bossIdle)} />
        <Btn value={`Aim: ${run.aim}`} width={86} onClick={() => (run.aim = AIMS[(AIMS.indexOf(run.aim) + 1) % AIMS.length])} />
        <Btn
          value={`From: ${run.aimSource}`}
          width={104}
          onClick={() => (run.aimSource = run.aimSource === 'camera' ? 'avatar' : 'camera')}
        />
      </UiEntity>
      <Knob label={`Push x${tuning.push.toFixed(2)}`} dec={() => (tuning.push = Math.max(0.1, tuning.push / 1.5))} inc={() => (tuning.push *= 1.5)} />
      <Knob
        label={`Feet offset ${tuning.feet.toFixed(2)}`}
        dec={() => (tuning.feet = Math.round((tuning.feet - 0.05) * 100) / 100)}
        inc={() => (tuning.feet = Math.round((tuning.feet + 0.05) * 100) / 100)}
      />
      <Label
        value={`feet y ${f.y.toFixed(2)}  ground ${airState.groundY.toFixed(2)}  ${airState.grounded ? 'GROUND' : 'AIR'}  peak ${airState.peak.toFixed(2)}`}
        fontSize={11}
        textAlign="middle-left"
        uiTransform={{ height: 15, width: 254 }}
      />
      <Label
        value={`chest y ${c.y.toFixed(2)}  r ${p.r.toFixed(1)}  ang ${p.deg.toFixed(0)}  xz ${f.x.toFixed(1)},${f.z.toFixed(1)}`}
        fontSize={11}
        textAlign="middle-left"
        uiTransform={{ height: 15, width: 254 }}
      />
      <Label
        value={`aim ${aim.dir.x.toFixed(2)},${aim.dir.y.toFixed(2)},${aim.dir.z.toFixed(2)}  flow ${run.flow}${run.frozen ? ' FROZEN' : ''}`}
        fontSize={11}
        textAlign="middle-left"
        uiTransform={{ height: 15, width: 254 }}
      />
      <Label
        value={`boss ${Math.ceil(run.bossHp)} min ${run.bossMinHp}  next ${Math.max(0, fightDebug.nextIn()).toFixed(1)}s  last ${fightDebug.lastMove()}`}
        fontSize={11}
        textAlign="middle-left"
        uiTransform={{ height: 15, width: 254 }}
      />
      <Label
        value={`tier under you ${pad ? TIER_NAMES[pad.tier] : '-'}  fight tier ${TIER_NAMES[climb.fightTier]}`}
        fontSize={11}
        textAlign="middle-left"
        uiTransform={{ height: 15, width: 254 }}
      />
      <Label
        value={`charge ${climb.charges.map((c, i) => `${i}:${c}`).join(' ')}`}
        fontSize={11}
        textAlign="middle-left"
        uiTransform={{ height: 15, width: 254 }}
      />
      <Label
        value={`eye sees you: ${eyeSeesPlayer() ? 'yes' : 'no'}  on mirror: ${mirror >= 0 ? mirror : '-'}`}
        fontSize={11}
        textAlign="middle-left"
        uiTransform={{ height: 15, width: 254 }}
      />
      <Label
        value={`now ${fightDebug.attack()}  shardlings ${fightDebug.shards()}  iframes ${run.iframes.toFixed(1)}`}
        fontSize={11}
        textAlign="middle-left"
        uiTransform={{ height: 15, width: 254 }}
      />
    </UiEntity>
  )
}

// ---------------- End screens ----------------

function StatRow(props: { k: string; v: string }) {
  return (
    <UiEntity uiTransform={{ flexDirection: 'row', height: 22, width: 460 }}>
      <Label value={props.k} fontSize={15} color={Color4.Gray()} textAlign="middle-left" uiTransform={{ width: 250, height: 22 }} />
      <Label value={props.v} fontSize={15} textAlign="middle-right" uiTransform={{ width: 210, height: 22 }} />
    </UiEntity>
  )
}

function deathTip(): string {
  const s = run.stats
  if (run.timeLeft <= 0) return 'Tip: the storm breaks at 0:00. Pick damage talents early and save Dawnbreak for the Overload windows.'
  if (s.washBacks >= 2) return 'Tip: ride the updrafts, not the edges. A fall washes you back and costs HP.'
  if (s.reflections === 0) return 'Tip: stand on a glowing mirror when the bolts charge. A bolt that hits a mirror goes back into the eye.'
  if (s.parries === 0 && run.level >= 2) return 'Tip: press F just as a Storm Orb reaches you. A parry sends it back into the eye and refunds the ward.'
  if (s.skyfallsSheltered === 0 && run.stage >= 2) return 'Tip: for Skyfall, get out of the eye\'s sight: under an arch roof or behind the spire.'
  if (s.sweepsJumped === 0 && run.stage >= 1) return 'Tip: jump the prism sweep as the beam reaches you, or get out of the eye\'s sight.'
  if (s.tonics === 0) return 'Tip: press 4 to drink a Storm Tonic (heals 35 %).'
  return 'Tip: keep moving. Jump the rings, stay off charged stone, and stomp the runes during an Overload.'
}

function EndScreen() {
  if ((run.flow !== 'dead' && run.flow !== 'won') || run.endDelay > 0) return null
  const won = run.flow === 'won'
  const s = run.stats
  const score = runScore(won)
  const grade = gradeFor(score)
  const acc = s.casts > 0 ? Math.round((s.castHits / s.casts) * 100) : 0
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: won ? Color4.create(0.04, 0.1, 0.18, 0.6) : Color4.create(0.15, 0.03, 0.12, 0.65) }}
    >
      <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', padding: 22 }} uiBackground={{ color: Color4.create(0, 0, 0, 0.8) }}>
        <Label value={won ? 'THE SENTINEL SHATTERS' : 'THE STORM BROKE YOU'} fontSize={42} color={won ? C.gold : Color4.Red()} uiTransform={{ height: 56, width: 640 }} />
        <Label
          value={won ? `Victory with ${fmt(run.timeLeft)} left and ${Math.ceil(run.hp)}/${run.maxHp} HP.` : run.deathReason}
          fontSize={17}
          uiTransform={{ height: 26, width: 640 }}
        />
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', margin: { top: 8 } }}>
          <Label value={grade} fontSize={72} color={grade === 'S' ? C.gold : grade === 'A' ? C.cyan : Color4.White()} uiTransform={{ width: 110, height: 90 }} />
          <UiEntity uiTransform={{ flexDirection: 'column' }}>
            <StatRow k="Score" v={`${score} / 100${run.bestGrade ? `   best grade ${run.bestGrade}` : ''}`} />
            <StatRow k="Time on the spire" v={fmt(s.elapsed)} />
            <StatRow k="Phase reached" v={`${s.phaseReached + 1}/${T.STORM_PHASES.length} · ${T.STORM_PHASES[s.phaseReached].name}`} />
            <StatRow k="Sentinel HP left" v={`${Math.ceil(run.bossHp)} / ${T.BOSS_HP}`} />
            <StatRow k="Level reached" v={`${run.level}   (${s.xp} XP)`} />
          </UiEntity>
        </UiEntity>
        <UiEntity uiTransform={{ flexDirection: 'column', margin: { top: 6, bottom: 6 } }}>
          <StatRow k="Damage dealt" v={`${Math.round(s.damageDealt)}`} />
          <StatRow k="Spark accuracy" v={`${acc} % (${s.castHits}/${s.casts})`} />
          <StatRow k="Crits · weak-spot hits" v={`${s.crits} · ${s.weakSpots}`} />
          <StatRow k="Reflections · parries · stomps" v={`${s.reflections} · ${s.parries} · ${s.stomps}`} />
          <StatRow k="Novas · lances · dashes · sunflares" v={`${s.novas} · ${s.lances} · ${s.dashes} · ${s.sunflares}`} />
          <StatRow k="Shardlings shattered" v={`${s.shardlings}`} />
          <StatRow k="Sweeps · rings jumped" v={`${s.sweepsJumped} · ${s.ringsJumped}`} />
          <StatRow k="Skyfalls sheltered · wash-backs" v={`${s.skyfallsSheltered} · ${s.washBacks}`} />
          <StatRow k="Hits taken · damage taken" v={`${s.hitsTaken} · ${Math.round(s.damageTaken)}`} />
          <StatRow k="Tonics drunk" v={`${s.tonics}`} />
          <StatRow k="Best win this session" v={run.bestWinLeft >= 0 ? `${fmt(run.bestWinLeft)} left` : '-'} />
          {run.god ? <StatRow k="God mode" v="ON (doesn't count)" /> : null}
        </UiEntity>
        <Label value={`Talents: ${talentSummary()}`} fontSize={13} color={C.gold} textWrap="wrap" uiTransform={{ width: 600, minHeight: 20 }} />
        {!won ? <Label value={deathTip()} fontSize={13} color={C.dim} textWrap="wrap" uiTransform={{ width: 600, minHeight: 20 }} /> : null}
        <UiEntity uiTransform={{ flexDirection: 'row', margin: { top: 8 } }}>
          <Button value="Retry now" variant="primary" fontSize={18} uiTransform={{ width: 180, height: 44, margin: 8 }} onMouseDown={retry} />
          <Button value="Back to start" variant="secondary" fontSize={18} uiTransform={{ width: 180, height: 44, margin: 8 }} onMouseDown={restart} />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}

function Root() {
  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute' }}>
      <Overlays />
      <BossPanel />
      <Callouts />
      <PlayerPanel />
      <StatsPanel />
      <Debug />
      <Picker />
      <EndScreen />
    </UiEntity>
  )
}

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(Root)
}

/** Drives UI-only animation (blinks). */
export function uiTick(dt: number) {
  blink += dt
}
