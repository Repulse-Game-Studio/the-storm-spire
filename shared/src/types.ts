// Plain data types shared by every platform.
// Nothing in shared/ may import from '@dcl/*', 'three', the DOM or Node.

/** A position, scale or direction. Coordinates are always in WORLD SPACE (see AGENTS.md). */
export type Vec3 = { x: number; y: number; z: number }

/** A rotation as a unit quaternion in world space (same convention as Decentraland). */
export type Quat = { x: number; y: number; z: number; w: number }

/** Colours are sRGB hex strings, e.g. '#ff8800'. Both platforms convert them the same way. */
export type HexColor = `#${string}`

/** Opaque handle to something a platform spawned. Only the platform that made it can read it. */
export type EntityId = number & { readonly __entityId: unique symbol }

export type TransformSpec = {
  position?: Vec3
  rotation?: Quat
  scale?: Vec3
  parent?: EntityId
}

export type ResolvedTransform = {
  position: Vec3
  rotation: Quat
  scale: Vec3
}

/**
 * Unit primitives. Both platforms build them with the same dimensions:
 * box 1×1×1, sphere diameter 1, cylinder diameter 1 × height 1,
 * plane 1×1 standing upright in the XY plane (rotate it to lay it flat).
 */
export type PrimitiveShape = 'box' | 'sphere' | 'cylinder' | 'plane'

export type MaterialSpec = {
  color?: HexColor
  /** Path relative to the repo's assets/ folder, e.g. 'textures/floor.png'. */
  texture?: string
  emissive?: HexColor
  emissiveIntensity?: number
  metallic?: number
  roughness?: number
}

export type SpawnOptions = {
  /** Solid to the player AND clickable. Default true. */
  collider?: boolean
  /** Rendered. Default true. `visible: false` + `collider: true` = an invisible wall/hitbox. */
  visible?: boolean
}

export type PlayerEmoteOptions = {
  /** Repeat until stopped or replaced. Default false. */
  loop?: boolean
  /** Only the upper body animates, so walking doesn't cancel it. Default false. */
  upperBody?: boolean
}

export type AnimationOptions = {
  /** Repeat until another clip plays or stopAnimation is called. Default true. A one-shot holds its last frame. */
  loop?: boolean
  /** Playback rate; 1 = normal speed. Default 1. */
  speed?: number
  /** Seconds to blend from the clip(s) playing now into this one. 0 = cut. Default 0.2. */
  fadeSeconds?: number
}

export type ClickOptions = {
  hoverText: string
  /** Metres from the player. Default 10. */
  maxDistance?: number
}

/**
 * Buttons shared code can read. Decentraland reserves WASD, Shift, Space and
 * right mouse for its own movement and camera, so only these are free:
 *   pointer   = left mouse (IA_POINTER)
 *   primary   = E          (IA_PRIMARY)
 *   secondary = F          (IA_SECONDARY)
 */
export type Action = 'pointer' | 'primary' | 'secondary'

export type EnvironmentSpec = {
  /** Equirectangular 2:1 image, relative to assets/. */
  skyTexture: string
  /** Seconds since midnight. Decentraland fixes the day cycle to this; web ignores it. */
  timeOfDaySeconds: number
  sun: { direction: Vec3; intensity: number; color: HexColor }
  /** Web only: Decentraland derives ambient light from its sky colours. */
  ambient: { sky: HexColor; ground: HexColor; intensity: number }
  fog?: { color: HexColor; density: number }
}

/**
 * Data the HUD shows. Each platform draws it its own way (React-ECS vs. HTML).
 * Shared code writes it every frame; `null` means "don't show this part".
 */
export type HudModel = {
  title: string
  /** Debug lines (position, facing, buttons held). */
  lines: string[]
  /** One-line prompt, e.g. the controls. */
  hint: string | null
  boss: { name: string; hp: number; maxHp: number } | null
  /** Seconds left; `warning` turns it red. */
  clock: { seconds: number; warning: boolean } | null
  player: {
    hp: number
    maxHp: number
    stamina: number
    maxStamina: number
    /** Short feedback such as 'BLOCKED' or 'GUARD BREAK'. */
    status: string | null
  } | null
  /** Big centre text: 'THE HARBINGER', 'VICTORY', … */
  banner: string | null
  results: { title: string; lines: string[] } | null
}

/** Things the HUD can ask the game to do (buttons). */
export type HudActions = {
  retry(): void
}
