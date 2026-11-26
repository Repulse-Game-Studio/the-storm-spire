// Preloading: ask the client to download every model, image, sound and video the scene ships as soon as it starts,
// instead of when the fight first uses each one. Without it the boss, the effects, the HUD art and the sounds pop in
// one by one during the first minute, worst of all in a freshly deployed World, whose files the client loads raw until
// Decentraland has converted them into asset bundles.
//
// tools/sync-dcl.mjs lists the files in preload.generated.json (models first, the cinematic videos last). One entity
// carries an AssetLoad with the whole list; the client caches what it preloads and serves later GltfContainers,
// textures and AudioSources from that cache. The entity is never removed, so the cache stays.
//
// The client reports each file (AssetLoadLoadingState); `preload` counts them, and a log line says when all are done
// and which ones failed. A client without AssetLoad support never reports, and the game loads as it did before.
import { AssetLoad, assetLoadLoadingStateSystem, engine, LoadingState } from '@dcl/sdk/ecs'
import { ASSET_ROOT } from './paths'
import manifest from './preload.generated.json'

const files = (manifest as { files: string[] }).files.map((f) => ASSET_ROOT + f)

/** Preload progress: files the client has finished (or failed) out of `total`, and seconds since the scene started. */
export const preload = { total: files.length, done: 0, failed: [] as string[], seconds: 0, finished: false }

const STATE_NAMES = ['unknown', 'loading', 'not found', 'error', 'finished']

export function setupPreload() {
  if (files.length === 0) return
  const e = engine.addEntity()
  AssetLoad.create(e, { assets: files })

  const settled = new Set<string>()
  assetLoadLoadingStateSystem.registerAssetLoadLoadingStateEntity(e, (ev) => {
    if (ev.currentState === LoadingState.LOADING || ev.currentState === LoadingState.UNKNOWN || settled.has(ev.asset)) return
    settled.add(ev.asset)
    preload.done++
    if (ev.currentState !== LoadingState.FINISHED) preload.failed.push(`${ev.asset} (${STATE_NAMES[ev.currentState] ?? ev.currentState})`)
    if (preload.done < preload.total) return
    preload.finished = true
    const errors = preload.failed.length ? `; ${preload.failed.length} failed: ${preload.failed.join(', ')}` : ''
    console.log(`[preload] ${preload.total} files in ${preload.seconds.toFixed(1)} s${errors}`)
  })

  engine.addSystem(function preloadClock(dt: number) {
    if (preload.finished) engine.removeSystem(preloadClock)
    else preload.seconds += dt
  })
}
