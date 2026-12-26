export type SystemSample = {cpu:number; usedGiB:number; plugged:boolean|null}
export type ModelSample = {tokens:number; tps:number; firstMs:number; totalMs:number}
export type Engine = 'CPU'|'Vulkan'|'Scene'
export type Preset = 'High'|'Light'
export type Warmup = {vramBytes:number; warmup:ModelSample; speechMs:number}
export function createSample(engine:Engine, seconds:number, preset:Preset, quick:boolean) {
  return {engine, seconds, preset, quick, started:new Date().toISOString(),
    frames:[] as number[], system:[] as SystemSample[], model:[] as ModelSample[],
    speech:[] as number[], cameraFrames:0, warmup:null as Warmup|null}
}
export type Sample = ReturnType<typeof createSample>
const mean = (a:number[])=>a.length ? +(a.reduce((x,y)=>x+y,0)/a.length).toFixed(2) : null
export function summarize(s: Sample) {
  const times = [...s.frames].sort((a,b)=>a-b)
  const total = times.length
  const within = times.filter(t=>t<=33).length
  const durationMs = times.reduce((sum,t)=>sum+t,0)
  const ok = total > 0 && within/total>=.95
  const valid = durationMs >= s.seconds*1000 && s.system.length > 0 &&
    (s.engine==='Scene' || (s.cameraFrames>0 && s.speech.length>0 && s.model.length>0 && !!s.warmup))
  return { ...s, durationMs:Math.round(durationMs), total, within,
    pct:total ? +(100*within/total).toFixed(2) : null,
    fps:durationMs ? +(total*1000/durationMs).toFixed(1) : null,
    p95:times[Math.ceil(.95*total)-1] ?? null,
    cpu:mean(s.system.map(t=>t.cpu)), peakGiB:s.system.length ? Math.max(...s.system.map(t=>t.usedGiB)):null,
    speechMs:mean(s.speech), tps:mean(s.model.map(t=>t.tps)), firstMs:mean(s.model.map(t=>t.firstMs)),
    status:!valid?'Incomplete':s.quick?'Quick':s.engine==='Vulkan'?'Trial':ok?'On target':'Below target'}
}
export type Result = ReturnType<typeof summarize>
