import type {Speaker} from './voice-gate'

export type RoutingMode = 'local' | 'public' | 'mixed' | 'study'
export type Route = 'direct' | 'local' | 'cloud' | 'mixed'

export interface RoutingRequest {
  voice?: Speaker
  text: string
  mode: RoutingMode
  public_excerpt: string
  cloud_consent: boolean
  offline: boolean
}

export interface RouteDecision {
  route: Route
  reason: string
}

export interface RouteRecord extends RouteDecision {
  firstRoute: Route
  attempts: string[]
  ms: number
  firstTextMs?: number | null
  ok: boolean
}

export interface Usage {
  localReady: boolean
  cloudConfigured: boolean
  cloudCalls: number
  cloudTokens: number
  cloudRemaining: number | null
  localHistory: RouteRecord[]
}

export interface RouteResult extends RouteRecord {
  result: {answer: string; steps: string[]} | null
  usage: Usage
}

export const routeNames: Record<Route,string> = {
  direct: 'Direct command', local: 'Local · Qwen3', cloud: 'Cloud · Groq', mixed: 'Cloud + local',
}

export const localRequest = (text: string, voice?: Speaker): RoutingRequest => ({
  text, voice, mode:'local', public_excerpt:'', cloud_consent:false, offline:!!voice,
})

export async function routingApi<T>(action: 'status'|'inspect'|'run', request?: RoutingRequest,
                                    signal?: AbortSignal, progress?: (text:string)=>void) {
  const result = await fetch('/routing/' + action, {
    method:'POST', signal,
    body:request ? JSON.stringify(request) : null,
    headers:{Authorization:'Bearer '+location.hash.slice(1),'Content-Type':'application/json',
      Accept:progress?'application/x-ndjson':'application/json'},
  })
  if (!result.ok) {
    const error = await result.json().catch(()=>null)
    throw Error(typeof error?.detail==='string' ? error.detail : 'The local routing service did not respond.')
  }
  if (!result.headers.get('content-type')?.startsWith('application/x-ndjson')) return await result.json() as T
  if (!result.body) throw Error('The local response was empty.')
  const reader=result.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer=''
  try {
    while (true) {
      const {value,done}=await reader.read()
      if (done) throw Error('The local response was interrupted.')
      buffer+=value
      const lines=buffer.split('\n')
      buffer=lines.pop()!
      for (const line of lines) {
        if (signal?.aborted) throw signal.reason
        if (!line.trim()) continue
        let event: {final?: T; partial?: unknown}
        try { event = JSON.parse(line) }
        catch { throw Error('The local response stream was malformed.') }
        if (event && event.final) return event.final
        if (event && typeof event.partial==='string') progress?.(event.partial)
      }
    }
  } finally {
    reader.releaseLock()
  }
}
