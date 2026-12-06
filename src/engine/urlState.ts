import type { LoanInput, StrategyDefinition } from './types'
import { simpleLoan } from './defaults'

export type AppMode = 'simple' | 'advanced'

export interface AppStateBlob {
  v: 1
  mode?: AppMode
  loan: LoanInput
  strategies: StrategyDefinition[]
  selectedStrategyIds: string[]
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4))
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + pad
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function compress(text: string): Promise<string> {
  if (typeof CompressionStream === 'undefined') {
    return 'u.' + toBase64Url(new TextEncoder().encode(text))
  }
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  const buf = await new Response(stream).arrayBuffer()
  return 'z.' + toBase64Url(new Uint8Array(buf))
}

async function decompress(payload: string): Promise<string> {
  if (payload.startsWith('u.')) {
    return new TextDecoder().decode(fromBase64Url(payload.slice(2)))
  }
  if (payload.startsWith('z.')) {
    const bytes = fromBase64Url(payload.slice(2))
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('gzip not supported')
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    return await new Response(stream).text()
  }
  return new TextDecoder().decode(fromBase64Url(payload))
}

export async function encodeState(state: AppStateBlob): Promise<string> {
  return compress(JSON.stringify(state))
}

export async function decodeState(hash: string): Promise<AppStateBlob | null> {
  try {
    const raw = hash.startsWith('#') ? hash.slice(1) : hash
    if (!raw) return null
    const json = await decompress(raw)
    const parsed = JSON.parse(json) as AppStateBlob
    if (parsed.v !== 1 || !parsed.loan || !parsed.strategies) return null
    return parsed
  } catch {
    return null
  }
}

export function defaultAppState(): AppStateBlob {
  const loan = simpleLoan()
  return {
    v: 1,
    mode: 'simple',
    loan,
    strategies: [],
    selectedStrategyIds: [],
  }
}
