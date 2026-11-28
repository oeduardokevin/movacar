import { useEffect, useRef, useState } from 'react'
import { BASE, HOUSES } from '../config'

// Consulta o CEP (ViaCEP) e devolve rua/bairro/cidade.
export async function lookupCEP(cepRaw) {
  const cep = (cepRaw || '').replace(/\D/g, '')
  if (cep.length !== 8) throw new Error('Digite os 8 números do CEP.')
  let res
  try { res = await fetch(`https://viacep.com.br/ws/${cep}/json/`) }
  catch { throw new Error('Não conseguimos consultar esse CEP agora. Digite o endereço.') }
  if (!res.ok) throw new Error('Não conseguimos consultar esse CEP agora.')
  const data = await res.json()
  if (data.erro) throw new Error('CEP não encontrado. Confira os números ou digite o endereço.')
  return { street: data.logradouro || '', district: data.bairro || '', city: data.localidade || '', uf: data.uf || '' }
}

export function haversine(a, b) {
  const R = 6371
  const toRad = (x) => (x * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

// Distância estimada de rua (linha reta × fator) a partir da casa de sócio MAIS DISTANTE do cliente
export function roadKm(point, settings) {
  if (!point || point.lat == null) return null
  const far = Math.max(...HOUSES.map((h) => haversine(h, point)))
  return Math.round(far * (settings.roadFactor || 1.3) * 10) / 10
}

export function travelFee(kmValue, settings) {
  if (kmValue == null) return { fee: 0, outOfArea: false, free: true, extraKm: 0 }
  const outOfArea = kmValue > settings.maxKm
  const extraKm = Math.max(0, Math.ceil(kmValue - settings.freeKm))
  const fee = settings.feeEnabled ? extraKm * settings.feePerKm : 0
  return { fee: Math.round(fee * 100) / 100, outOfArea, free: extraKm === 0, extraKm }
}

export function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Seu navegador não permite localização. Digite o CEP ou o endereço.'))
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => reject(new Error('Não conseguimos sua localização. Digite o CEP ou o endereço.')),
      { enableHighAccuracy: true, timeout: 10000 }
    )
  })
}

// ---------------------------------------------------------------------
//  Endereço → coordenadas (OpenStreetMap). Tenta do mais exato ao mais
//  genérico: rua+número → rua → bairro → CEP → cidade.
// ---------------------------------------------------------------------
const MG_BOX = '-51.1,-14.2,-39.8,-22.95' // limita a busca a Minas Gerais
const cache = new Map()

async function withTimeout(url, ms = 6000) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), ms)
  try { const r = await fetch(url, { signal: ctrl.signal, headers: { 'Accept-Language': 'pt-BR' } }); if (!r.ok) throw new Error(String(r.status)); return await r.json() }
  finally { clearTimeout(t) }
}

async function nominatim(params) {
  const q = new URLSearchParams({ format: 'jsonv2', limit: '1', countrycodes: 'br', viewbox: MG_BOX, bounded: '1', ...params })
  const d = await withTimeout(`https://nominatim.openstreetmap.org/search?${q}`)
  return d?.[0] ? { lat: Number(d[0].lat), lng: Number(d[0].lon) } : null
}
async function photon(text) {
  const q = new URLSearchParams({ q: text, limit: '1', lat: String(BASE.lat), lon: String(BASE.lng), lang: 'default' })
  const d = await withTimeout(`https://photon.komoot.io/api/?${q}`)
  const f = d?.features?.[0]
  if (!f) return null
  const [lng, lat] = f.geometry.coordinates
  // descarta resultados fora de MG
  if (lat > -14 || lat < -23 || lng < -51.2 || lng > -39.7) return null
  return { lat, lng }
}

export async function geocodeAddress({ street, number, district, city, cep }) {
  const c = (city || 'Belo Horizonte').trim()
  const key = JSON.stringify([street, number, district, c, cep].map((x) => (x || '').trim().toLowerCase()))
  if (cache.has(key)) return cache.get(key)
  const tries = []
  if (street) tries.push({ precision: 'rua', n: { street: `${number ? number + ' ' : ''}${street}`, city: c, state: 'MG' }, p: `${street} ${number || ''}, ${district || ''}, ${c}, MG` })
  if (street && number) tries.push({ precision: 'rua', n: { street, city: c, state: 'MG' } })
  if (district) tries.push({ precision: 'bairro', n: { q: `${district}, ${c}, MG` }, p: `${district}, ${c}, MG` })
  if (cep && cep.replace(/\D/g, '').length === 8) tries.push({ precision: 'cep', n: { postalcode: cep.replace(/\D/g, '').replace(/^(\d{5})/, '$1-'), country: 'Brasil' } })
  tries.push({ precision: 'cidade', n: { city: c, state: 'MG' }, p: `${c}, MG` })
  let failures = 0
  for (const t of tries) {
    let hit = null
    try { hit = await nominatim(t.n) } catch { failures++ }
    if (!hit && t.p) { try { hit = await photon(t.p) } catch { failures++ } }
    if (hit) { const out = { ...hit, precision: t.precision }; cache.set(key, out); return out }
  }
  if (failures) throw new Error('Não conseguimos calcular a distância agora. Confira a internet ou use o GPS.')
  return null
}

// Coordenadas → endereço (para quem usa o GPS)
export async function reverseGeocode(p) {
  try {
    const q = new URLSearchParams({ format: 'jsonv2', lat: String(p.lat), lon: String(p.lng), zoom: '18', addressdetails: '1' })
    const d = await withTimeout(`https://nominatim.openstreetmap.org/reverse?${q}`)
    const a = d?.address || {}
    return {
      street: a.road || a.pedestrian || '',
      number: a.house_number || '',
      district: a.suburb || a.neighbourhood || a.quarter || a.city_district || '',
      city: a.city || a.town || a.municipality || a.village || '',
      cep: (a.postcode || '').replace(/\D/g, '').slice(0, 8),
    }
  } catch { return null }
}

// Distância de carro pela rua (OSRM) de cada casa dos sócios até o cliente; vale a MAIOR (casa mais distante).
// Uma consulta só (tabela de distâncias). Se falhar, usa linha reta × fator, também pela casa mais distante.
const routeCache = new Map()
export async function drivingKm(point, settings) {
  const key = `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`
  if (routeCache.has(key)) return routeCache.get(key)
  try {
    const coords = [...HOUSES, point].map((p) => `${p.lng},${p.lat}`).join(';')
    const sources = HOUSES.map((_, i) => i).join(';')
    const d = await withTimeout(`https://router.project-osrm.org/table/v1/driving/${coords}?sources=${sources}&destinations=${HOUSES.length}&annotations=distance`, 5000)
    const list = (d?.distances || []).map((row) => row?.[0]).filter((m) => m > 0)
    if (list.length === HOUSES.length) { const v = Math.round(Math.max(...list) / 100) / 10; routeCache.set(key, v); return v }
  } catch { /* usa a estimativa */ }
  return roadKm(point, settings)
}

// ---------------------------------------------------------------------
//  Hook: recebe os campos do endereço, devolve ponto + km (com espera
//  de 700 ms depois da última tecla, para não consultar a cada letra).
// ---------------------------------------------------------------------
export function useAddressDistance({ street, number, district, city, cep, gps }, settings, { enabled = true } = {}) {
  const [state, setState] = useState({ point: null, km: null, precision: null, loading: false, error: '' })
  const seq = useRef(0)
  const ready = Boolean(gps) || Boolean((street && street.trim().length > 2) || (district && district.trim().length > 2) || (cep && cep.replace(/\D/g, '').length === 8))
  const sig = gps ? `gps:${gps.lat},${gps.lng}` : JSON.stringify([street, number, district, city, cep].map((x) => (x || '').trim().toLowerCase()))
  useEffect(() => {
    if (!enabled) return
    if (!ready) { setState({ point: null, km: null, precision: null, loading: false, error: '' }); return }
    const id = ++seq.current
    setState((s) => ({ ...s, loading: true, error: '' }))
    const t = setTimeout(async () => {
      try {
        const point = gps ? { ...gps, precision: 'gps' } : await geocodeAddress({ street, number, district, city, cep })
        if (id !== seq.current) return
        if (!point) { setState({ point: null, km: null, precision: null, loading: false, error: 'Não achamos esse endereço no mapa. Confira o bairro e a cidade, ou use o GPS.' }); return }
        const km = await drivingKm(point, settings)
        if (id !== seq.current) return
        setState({ point, km, precision: point.precision, loading: false, error: '' })
      } catch (e) {
        if (id === seq.current) setState({ point: null, km: null, precision: null, loading: false, error: e.message })
      }
    }, gps ? 0 : 700)
    return () => clearTimeout(t)
  }, [sig, enabled, settings.roadFactor]) // eslint-disable-line
  return state
}
