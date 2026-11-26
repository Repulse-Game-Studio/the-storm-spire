// What the HUD reads from platforms/dcl/src/cinema.ts: no cinematic plays in the preview.
export const cinema = { step: 'off' as 'off' | 'in' | 'load' | 'play', clip: 'intro' as 'intro' | 'outro', black: 0, t: 0 }
export const cinemaDebug = () => `${cinema.clip} ${cinema.step}`
