// =====================================================================
//  Instalar o app (PWA): guarda o convite nativo do Android/Chrome/Edge
//  para mostrar o botão "Instalar app" na hora certa.
// =====================================================================
import { useSyncExternalStore } from 'react'

let deferred = null
let installed = false
const subs = new Set()
const emit = () => subs.forEach((f) => f())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; emit() })
  window.addEventListener('appinstalled', () => { deferred = null; installed = true; emit() })
}

export const canInstall = () => Boolean(deferred)
export const wasInstalled = () => installed
export async function promptInstall() {
  if (!deferred) return false
  const e = deferred
  deferred = null
  e.prompt()
  const { outcome } = await e.userChoice.catch(() => ({ outcome: 'dismissed' }))
  emit()
  return outcome === 'accepted'
}
export function useInstall() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => `${Boolean(deferred)}-${installed}`, () => 'false-false')
}
