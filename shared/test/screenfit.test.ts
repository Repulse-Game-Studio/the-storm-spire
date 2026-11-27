import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DESIGN, fitCanvas, MOBILE_HEIGHT } from '../src/spire/screenfit.ts'
import { keyLabel, TOUCH } from '../src/spire/onboarding.ts'

const none = { top: 0, left: 0, right: 0, bottom: 0 }

test('fitCanvas: a 16:9 desktop is the design canvas, unchanged', () => {
  for (const [w, h] of [[1920, 1080], [2560, 1440], [1280, 720]]) {
    const f = fitCanvas(w, h, none, false)
    assert.deepEqual([f.virtualWidth, f.virtualHeight], [DESIGN.w, DESIGN.h])
    assert.deepEqual(f.view, { w: DESIGN.w, h: DESIGN.h })
  }
})

test('fitCanvas: wider screens grow the width, narrower ones the height', () => {
  const ultra = fitCanvas(3440, 1440, none, false)
  assert.equal(ultra.virtualHeight, 1080)
  assert.equal(ultra.virtualWidth, 2580)
  const tall = fitCanvas(1920, 1200, none, false)
  assert.equal(tall.virtualWidth, 1920)
  assert.equal(tall.virtualHeight, 1200)
})

test('fitCanvas: a phone gets the shorter canvas (bigger HUD), never exactly 16:9', () => {
  const phone = fitCanvas(2400, 1080, none, true)
  assert.equal(phone.virtualHeight, MOBILE_HEIGHT)
  assert.equal(phone.virtualWidth, 2000)
  const sixteenNine = fitCanvas(1920, 1080, none, true)
  assert.notEqual(sixteenNine.virtualWidth * 9, sixteenNine.virtualHeight * 16)
  // The canvas is always at least the design shape at the mobile size, so every screen fits.
  const tablet = fitCanvas(2048, 1536, none, true)
  assert.ok(tablet.virtualWidth >= 1600 && tablet.virtualHeight >= MOBILE_HEIGHT)
})

test('fitCanvas: safe-area insets come off the view, in virtual px', () => {
  // 2400 x 1080 canvas px drawn as 2000 x 900: 1.2 canvas px per virtual px.
  const f = fitCanvas(2400, 1080, { top: 0, left: 120, right: 60, bottom: 24 }, true)
  assert.equal(f.view.w, 2000 - 150)
  assert.equal(f.view.h, 900 - 20)
})

test('fitCanvas: no canvas info yet falls back to the design canvas', () => {
  assert.deepEqual(fitCanvas(0, 0, undefined, true).view, DESIGN)
})

test('keyLabel: keys on a keyboard, ability names on a touch screen', () => {
  assert.equal(keyLabel('F', false), 'F')
  assert.equal(keyLabel('F', true), TOUCH.keys.F)
  assert.equal(keyLabel('', true), '')
})
