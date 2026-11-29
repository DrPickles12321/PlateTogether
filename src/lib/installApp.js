// Whether to suggest installing the app to the home screen, and how. Installed, it opens full screen with no
// browser bars, keeps its own storage, and (on iPhone) is the only way web notifications work.

// 'ios' | 'android' | 'other', from the user agent. iPadOS reports itself as a Mac; touch points tell them apart.
export function platformOf({ userAgent = '', maxTouchPoints = 0 } = {}) {
  if (/iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  return 'other'
}

// Already running as an installed app.
export function isInstalled({ standalone = false, displayStandalone = false } = {}) {
  return !!(standalone || displayStandalone)
}

// iPhone: show the Share → Add to Home Screen steps (Safari has no install prompt).
// Android: only when the browser has offered its own install prompt.
export function installHint({ platform, installed, canPrompt = false }) {
  if (installed) return null
  if (platform === 'ios') return 'ios-steps'
  if (platform === 'android' && canPrompt) return 'prompt'
  return null
}
