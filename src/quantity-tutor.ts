import {lookupUnit,sameDim} from './engineering-math.ts'

type Check={formula:string;value?:number;unit?:string;missing?:string}
const numeric=/[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/gi
// Deliberately restricted to one problem with explicit quantities. Unknown forms return
// null for the normal tutor. No expression or executable code is evaluated.
export function verifyProblem(input:string):Check|null {
  const s=input.trim().replaceAll('²','^2').replaceAll('Ω','ohm').replaceAll('µ','u').replaceAll('μ','u')
  if(s.length>600||s.split('?').length>2)return null
  const simple=(formula:string,value:number):Check|null=>Number.isFinite(value)?{formula,value,unit:''}:null
  const matrix=/\[\[([-\d.,\s]+)\],\s*\[([-\d.,\s]+)\]\]/.exec(s)
  if(matrix&&/determinant/i.test(s)){
    const rows=matrix.slice(1).map(row=>row.split(',').map(Number))
    if(rows.every(row=>row.length===2)){
      const [[a,b],[c,d]]=rows
      return simple('det = ad − bc',a*d-b*c)
    }
  }
  const vector=/vector\s*\(([-\d.,\s]+)\)/i.exec(s)
  if(vector&&/magnitude|euclidean norm/i.test(s))return simple('‖v‖ = √Σ vᵢ²',Math.hypot(...vector[1].split(',').map(Number)))
  const poly=/(?:derivative of (?:f\(x\)\s*=\s*)?|integral of )([+-]?\d*\.?\d*x(?:\^\d+)?(?:\s*[+-]\s*\d*\.?\d*x(?:\^\d+)?)*)\s+(?:evaluated )?(?:at x\s*=\s*([+-]?[\d.]+)|from x\s*=\s*([+-]?[\d.]+) to x\s*=\s*([+-]?[\d.]+))/i.exec(s)
  if(poly){
    const integral=poly[2]===undefined
    let value=0
    for(const term of poly[1].replaceAll(' ','').matchAll(/([+-]?)([\d.]*)x(?:\^(\d+))?/gi)){
      const c=(term[1]==='-'?-1:1)*Number(term[2]||1),n=Number(term[3]||1)
      value+=integral?c*(Number(poly[4])**(n+1)-Number(poly[3])**(n+1))/(n+1):c*n*Number(poly[2])**(n-1)
    }
    return simple(integral?'Apply the power rule and subtract the lower limit.':'Differentiate each term with the power rule, then substitute x.',value)
  }
  const q=new Map<string,number[]>()
  const pattern=new RegExp('('+numeric.source+')\\s*(m/s\\^2|km/h|m/s|m\\^2|kg|[pnumkM]?(?:ohm|Pa|Hz|V|A|F|J|N|W|s|m|C))\\b','g')
  for(const m of s.matchAll(pattern)){
    const measure=lookupUnit(m[2])
    if(!measure)return null
    const base=['V','A','F','ohm','J','N','s','m','kg','m^2','m/s','m/s^2','Hz'].find(k=>{
      const def=lookupUnit(k)
      return def&&sameDim(measure.dim,def.dim)
    })
    if(!base)return null
    q.set(base,[...(q.get(base)??[]),Number(m[1])*measure.scale])
  }
  if(!q.size)return null
  const output=(formula:string,value:number,unit:string):Check|null=>{
    const requested=/(?:in|to)\s+([a-zA-Z/]+)[.?!]?$/.exec(s)?.[1]
    const target=requested&&lookupUnit(requested)
    if(target&&!sameDim(target.dim,lookupUnit(unit)!.dim))return null
    if(!Number.isFinite(value))return null
    return {formula,value:Number((value/(target?target.scale:1)).toPrecision(10)),unit:target?requested:unit}
  }
  function rule(formula:string,unit:string,inputs:string[],fn:(...v:number[])=>number):Check|null{
    const seen=new Map<string,number>(),args:number[]=[]
    for(const key of inputs){
      const i=seen.get(key)??0
      const v=q.get(key)?.[i]
      if(v===undefined)return {formula,missing:key}
      seen.set(key,i+1);args.push(v)
    }
    if([...q].some(([k,vs])=>vs.length!==seen.get(k)))return null
    return output(formula,fn(...args),unit)
  }
  if(/capacitor/i.test(s)&&/current/i.test(s)){
    if(/constant (?:steady )?(?:DC )?voltage|steady[- ]state DC/i.test(s)&&!/(ramp|rises|changes|falls)/i.test(s))return output('i = C dV/dt. Constant voltage has zero slope.',0,'A')
    if(/linear/i.test(s))return rule('i = C (V₂ − V₁) / Δt','A',['F','V','V','s'],(c,a,b,t)=>t>0?c*(b-a)/t:NaN)
  }
  if(/resistance/i.test(s)&&/series|parallel/i.test(s)&&q.size===1&&q.has('ohm')){
    const r=q.get('ohm')!
    if(r.length<2||r.some(v=>v<=0))return null
    const sum=(vs:number[])=>vs.reduce((x,y)=>x+y)
    return /parallel/i.test(s)?output('R = 1 / Σ(1/Rᵢ)',1/sum(r.map(v=>1/v)),'ohm'):output('R = ΣRᵢ',sum(r),'ohm')
  }
  if(/time constant/i.test(s))return rule('τ = RC','s',['ohm','F'],(r,c)=>r*c)
  if(/charge stored/i.test(s))return rule('Q = CV','C',['F','V'],(c,v)=>c*v)
  if(/resistor/i.test(s)){
    if(/voltage drop/i.test(s))return rule('V = IR','V',['A','ohm'],(i,r)=>i*r)
    if(/power/i.test(s))return rule('P = V²/R','W',['V','ohm'],(v,r)=>v*v/r)
    if(/current/i.test(s))return rule('I = V/R','A',['V','ohm'],(v,r)=>v/r)
  }
  if(/kinetic energy/i.test(s))return rule('E = mv²/2','J',['kg','m/s'],(m,v)=>m*v*v/2)
  if(/pressure/i.test(s))return rule('P = F/A','Pa',['N','m^2'],(f,a)=>f/a)
  if(/force/i.test(s)&&/accelerat/i.test(s))return rule('F = ma','N',['kg','m/s^2'],(m,a)=>m*a)
  if(/work/i.test(s)&&/along the direction/i.test(s))return rule('W = Fd','J',['N','m'],(f,d)=>f*d)
  if(/period/i.test(s)&&q.has('Hz'))return rule('T = 1/f','s',['Hz'],f=>1/f)
  if(/speed/i.test(s)&&q.has('m/s'))return rule('v in m/s = v in km/h ÷ 3.6','m/s',['m/s'],v=>v)
  if(/absorbs.+rejects/i.test(s)&&/net work/i.test(s))return rule('W = Qᵢₙ − Qₒᵤₜ','J',['J','J'],(a,b)=>a-b)
  if(/receives.+does/i.test(s)&&/internal energy/i.test(s))return rule('ΔU = Q − W','J',['J','J'],(a,b)=>a-b)
  return null
}
