// The boss cast the HUD reads (platforms/dcl/src/stormkit.ts `cast`), set by the preview's scenarios.
import { Color4 } from './math'
export const cast = {
  state: 'off' as 'off' | 'cast' | 'live',
  t: 0,
  len: 0,
  liveT: 0,
  kinds: [] as string[],
  name: '',
  key: '',
  todo: '',
  color: Color4.White()
}
export const eyeSeesPlayer = () => true
