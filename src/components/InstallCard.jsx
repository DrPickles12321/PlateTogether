import { useEffect, useState } from 'react'
import Icon from './Icon'
import { platformOf, isInstalled, installHint } from '../lib/installApp'

// "Put Plate Together on your home screen". iPhone gets the Share steps (Safari has no install button);
// Android gets the browser's own install prompt, kept from the moment the browser offers it.
let deferredPrompt = null
const listeners = new Set()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault()
    deferredPrompt = e
    listeners.forEach(fn => fn())
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    listeners.forEach(fn => fn())
  })
}

const HIDE_KEY = 'pt:installHintHidden'
const readHidden = () => { try { return localStorage.getItem(HIDE_KEY) === '1' } catch { return false } }

function currentHint() {
  const platform = platformOf({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints })
  const installed = isInstalled({
    standalone: navigator.standalone === true,
    displayStandalone: window.matchMedia?.('(display-mode: standalone)').matches,
  })
  return installHint({ platform, installed, canPrompt: !!deferredPrompt })
}

export default function InstallCard({ dismissible = false }) {
  const [hint, setHint] = useState(currentHint)
  const [hidden, setHidden] = useState(() => dismissible && readHidden())

  useEffect(() => {
    const update = () => setHint(currentHint())
    listeners.add(update)
    return () => { listeners.delete(update) }
  }, [])

  if (!hint || hidden) return null

  function hide() {
    setHidden(true)
    try { localStorage.setItem(HIDE_KEY, '1') } catch { /* private mode: hidden for this visit only */ }
  }

  async function install() {
    const prompt = deferredPrompt
    if (!prompt) return
    prompt.prompt()
    await prompt.userChoice.catch(() => null)
    deferredPrompt = null
    setHint(currentHint())
  }

  return (
    <section aria-labelledby="install-title" style={{ background: 'var(--ink-light)', padding: '14px 16px', borderRadius: 'var(--radius)', margin: '16px 0' }}>
      <h2 id="install-title" style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink-hover)', marginBottom: 4 }}>
        Put Plate Together on your home screen
      </h2>
      <p style={{ fontSize: 14, color: 'var(--text-dark)', lineHeight: 1.5 }}>
        It opens full screen like an app, one tap from your home screen.
        {hint === 'ios-steps' && ' It is also the only way an iPhone can show its notifications.'}
      </p>
      {hint === 'ios-steps' ? (
        <ol style={{ listStyle: 'decimal', margin: '8px 0 0', paddingLeft: 22, fontSize: 14, lineHeight: 1.7, color: 'var(--text-dark)' }}>
          <li>Tap <strong>Share</strong> <Icon name="share" size={15} style={{ display: 'inline-block', verticalAlign: '-2px' }} /> in Safari's toolbar.</li>
          <li>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
          <li>Open Plate Together from your home screen and sign in once more.</li>
        </ol>
      ) : (
        <button type="button" className="btn btn-primary" onClick={install} style={{ marginTop: 10 }}>Install the app</button>
      )}
      {dismissible && (
        <button type="button" className="btn btn-link" onClick={hide} style={{ fontSize: 14, marginTop: 4 }}>Not now</button>
      )}
    </section>
  )
}
