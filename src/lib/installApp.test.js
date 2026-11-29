import { describe, it, expect } from 'vitest'
import { platformOf, isInstalled, installHint } from './installApp'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'

describe('platformOf', () => {
  it('tells iPhone, iPad (which says Mac), Android and desktop apart', () => {
    expect(platformOf({ userAgent: IPHONE })).toBe('ios')
    expect(platformOf({ userAgent: IPAD, maxTouchPoints: 5 })).toBe('ios')
    expect(platformOf({ userAgent: IPAD, maxTouchPoints: 0 })).toBe('other')
    expect(platformOf({ userAgent: ANDROID })).toBe('android')
  })
})

describe('installHint', () => {
  it('shows nothing once installed', () => {
    expect(installHint({ platform: 'ios', installed: isInstalled({ standalone: true }) })).toBeNull()
    expect(installHint({ platform: 'android', installed: isInstalled({ displayStandalone: true }), canPrompt: true })).toBeNull()
  })
  it('shows the Share steps on iPhone, the browser prompt on Android only when offered', () => {
    expect(installHint({ platform: 'ios', installed: false })).toBe('ios-steps')
    expect(installHint({ platform: 'android', installed: false, canPrompt: false })).toBeNull()
    expect(installHint({ platform: 'android', installed: false, canPrompt: true })).toBe('prompt')
    expect(installHint({ platform: 'other', installed: false, canPrompt: true })).toBeNull()
  })
})
