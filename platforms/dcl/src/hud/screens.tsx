// The lobby title (left: a small yellow caption, the tall poster title, the yellow tape) and the end screen (win or
// death) in the same language: a violet slab with the rim and the hard shadow, heavy italic, yellow accents.
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { END, LOBBY } from '@shared/spire/onboarding'
import { T, TalentId } from '@shared/spire/tuning'
import { gradeFor, restart, retry, runScore } from '../fight'
import { run, screen } from '../state'
import { ui } from './art'
import { Box, fitSize, Glyph, KeyCap, Pip, SlabBox, slabBoxW, textW, Txt } from './parts'
import { SLABS, TAPE } from './shapes'
import { C, clamp01, fmt, withA } from './theme'

export function Lobby() {
  if (run.flow !== 'lobby' || screen.titleT <= 0) return null
  const a = clamp01(screen.titleT / 0.6)
  const tapeW = Math.ceil(textW(LOBBY.tape, 30, 'anton') + 68)
  const tex = ui('tape')
  const s = (TAPE.notch + 1) / TAPE.texW
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 290, left: 120 }, flexDirection: 'column', opacity: a }}>
      <Txt v={LOBBY.kicker} size={22} w={700} h={26} face="archivo" color={C.yel} align="middle-left" shadow={2} />
      <UiEntity uiTransform={{ height: 12 }} />
      {LOBBY.title.map((line) => (
        <Txt key={line} v={line} size={170} w={Math.ceil(textW(line, 170, 'anton') + 40)} h={153} face="anton" align="middle-left" shadow={8} />
      ))}
      <UiEntity uiTransform={{ height: 12 }} />
      <UiEntity
        uiTransform={{ width: tapeW, height: TAPE.h, justifyContent: 'center', alignItems: 'center' }}
        uiBackground={tex ? { textureMode: 'nine-slices', texture: { src: tex }, textureSlices: { left: s, right: s, top: 0, bottom: 0 } } : { color: C.yel }}
      >
        <Txt v={LOBBY.tape} size={30} w={tapeW - 60} h={TAPE.h} face="anton" color={C.violet} />
      </UiEntity>
    </UiEntity>
  )
}

function Row(props: { key?: string | number; k: string; v: string; w: number; size?: number }) {
  const s = props.size ?? 18
  return (
    <UiEntity uiTransform={{ width: props.w, height: s + 10, flexDirection: 'row', alignItems: 'center' }}>
      <Txt v={props.k} size={s} w={props.w * 0.62} h={s + 10} color={withA(C.white, 0.75)} align="middle-left" />
      <Txt v={props.v} size={s} w={props.w * 0.38} h={s + 10} face="archivo" align="middle-right" />
    </UiEntity>
  )
}

function deathTip(): string {
  const s = run.stats
  if (run.timeLeft <= 0) return END.tips.time
  if (s.washBacks >= 2) return END.tips.wash
  if (s.parries === 0 && run.level >= 2) return END.tips.parry
  if (s.skyfallsSheltered === 0 && run.stage >= 2) return END.tips.skyfall
  if (s.sweepsJumped === 0 && run.stage >= 1) return END.tips.sweep
  if (s.tonics === 0) return END.tips.tonic
  return END.tips.move
}

function Btn(props: { v: string; k: string; yellow?: boolean; onClick: () => void }) {
  const name = props.yellow ? 'btn' : 'btnV'
  const tw = Math.ceil(textW(props.v, 24, 'archivo') + 12)
  const body = tw + 80
  return (
    <SlabBox name={name} w={slabBoxW(name, body)} onClick={props.onClick} margin={{ left: 12, right: 12 }}>
      <KeyCap k={props.k} />
      <UiEntity uiTransform={{ width: 10, height: 1 }} />
      <Txt v={props.v} size={24} w={tw} h={SLABS.btn.h} face="archivo" color={props.yellow ? C.ink : C.white} />
    </SlabBox>
  )
}

const PW = 860
const PH = 640

export function EndScreen() {
  if ((run.flow !== 'dead' && run.flow !== 'won') || run.endDelay > 0) return null
  const won = run.flow === 'won'
  const s = run.stats
  const score = runScore(won)
  const grade = gradeFor(score)
  const R = END.rows
  const rows: [string, string][] = [
    [R.damage, `${Math.round(s.damageDealt)}`],
    [R.wisp, `${s.wispHits}/${s.wispShots}`],
    [R.crits, `${s.crits} / ${s.weakSpots}`],
    [R.skill, `${s.dodges} / ${s.parries} / ${s.stomps}`],
    [R.spells, `${s.lances} (${s.lanceHits}) / ${s.dashes} / ${s.sunflares}`],
    [R.shards, `${s.shardlings}`],
    [R.jumps, `${s.sweepsJumped} / ${s.ringsJumped}`],
    [R.shelter, `${s.skyfallsSheltered} / ${s.washBacks}`],
    [R.hits, `${s.hitsTaken} / ${Math.round(s.damageTaken)}`],
    [R.tonics, `${s.tonics}`],
    [R.best, run.bestWinLeft >= 0 ? fmt(run.bestWinLeft) : '-'],
    run.god ? [R.god, 'ON'] : ['', '']
  ]
  const Hd = END.head
  const talents = (Object.keys(run.talents) as TalentId[]).filter((id) => run.talents[id] > 0)
  const title = won ? END.won : END.lost
  const inner = PW - 60
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: withA(C.ink, won ? 0.45 : 0.6) }}
    >
      <Box w={PW} h={PH} fill={C.violet} rim={C.rim} column align="center" justify="flex-start" pad={24}>
        <Txt v={title} size={fitSize(title, 60, inner, 'archivo')} w={inner} h={70} face="archivo" color={won ? C.yel : C.magenta} shadow={5} />
        <Txt v={won ? END.wonLine(fmt(run.timeLeft), Math.ceil(run.hp), run.maxHp) : run.deathReason} size={20} w={inner} h={28} />
        <UiEntity uiTransform={{ width: inner, height: 150, flexDirection: 'row', alignItems: 'center', margin: { top: 8 } }}>
          <UiEntity uiTransform={{ width: 200, height: 120, justifyContent: 'center', alignItems: 'center' }}>
            <SlabBox name="lvl" w={slabBoxW('lvl', 90)}>
              <Txt v={grade} size={60} w={90} h={90} face="archivo" color={C.ink} />
            </SlabBox>
          </UiEntity>
          <UiEntity uiTransform={{ width: inner - 220, flexDirection: 'column' }}>
            <Row k={Hd.score} v={`${score} / 100${run.bestGrade ? `  BEST ${run.bestGrade}` : ''}`} w={inner - 220} size={20} />
            <Row k={Hd.time} v={fmt(s.elapsed)} w={inner - 220} size={20} />
            <Row k={Hd.phase} v={`${s.phaseReached + 1}/${T.STORM_PHASES.length}  ${T.STORM_PHASES[s.phaseReached].name.toUpperCase()}`} w={inner - 220} size={20} />
            <Row k={Hd.hp} v={`${Math.ceil(run.bossHp)} / ${T.BOSS_HP}`} w={inner - 220} size={20} />
          </UiEntity>
        </UiEntity>
        <UiEntity uiTransform={{ width: inner, height: 4, margin: { top: 6, bottom: 8 } }} uiBackground={{ color: withA(C.rim, 0.5) }} />
        <UiEntity uiTransform={{ width: inner, height: 170, flexDirection: 'row', justifyContent: 'space-between' }}>
          {[0, 1].map((col) => (
            <UiEntity key={col} uiTransform={{ width: inner / 2 - 20, flexDirection: 'column' }}>
              {rows.slice(col * 6, col * 6 + 6).map(([k, v], i) => (
                <Row key={i} k={k} v={v} w={inner / 2 - 20} />
              ))}
            </UiEntity>
          ))}
        </UiEntity>
        <UiEntity uiTransform={{ width: inner, height: 52, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
          {talents.map((id) => (
            <UiEntity key={id} uiTransform={{ width: 48, height: 52, flexDirection: 'column', alignItems: 'center' }}>
              <Glyph id={id} size={36} color={C.yel} />
              <UiEntity uiTransform={{ height: 12, flexDirection: 'row' }}>
                {Array.from({ length: Math.min(run.talents[id], 4) }, (_x, i) => (
                  <Pip key={i} size={10} color={C.yel} />
                ))}
              </UiEntity>
            </UiEntity>
          ))}
        </UiEntity>
        {!won ? <Txt v={deathTip()} size={18} w={inner} h={46} wrap /> : <UiEntity uiTransform={{ width: 1, height: 46 }} />}
        <UiEntity uiTransform={{ width: inner, height: 70, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }}>
          <Btn v={END.retry} k="E" yellow onClick={retry} />
          <Btn v={END.back} k="F" onClick={restart} />
        </UiEntity>
      </Box>
    </UiEntity>
  )
}
