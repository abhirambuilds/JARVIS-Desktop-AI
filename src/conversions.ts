// Length and speed unit lists and factors adapted from Sukeesh/Jarvis,
// jarviscli/plugins/{length_conv,speed_conv}.py at 0c62c730de3af69d0105d0bbc7c65feee25c6f67.
// Copyright (c) 2017 Sukeesh. MIT license in public/Sukeesh-Jarvis-LICENSE.txt.
// Use a common base per dimension, keeping exact ratios until formatting.
type Unit={dimension:string;scale:number;offset:number;label:string}
const units=new Map<string,Unit>()
function unit(dimension:string,scale:number,aliases:string,offset=0){
  const [label,...rest]=aliases.split('|')
  for(const alias of [label,...rest])units.set(alias,{dimension,scale,offset,label})
}
for(const [prefix,symbol,scale] of [
  ['nano','n',1e-9],['micro','μ',1e-6],['milli','m',.001],['centi','c',.01],
  ['deci','d',.1],['','',1],['kilo','k',1000],
] as const)unit('length',scale,prefix+'meters|'+prefix+'meter|'+prefix+'metres|'+prefix+'metre|'+symbol+'m'+(prefix==='micro'?'|um|mum':''))
unit('length',1609.344,'miles|mile|mi')
unit('length',.9144,'yards|yard|yd')
unit('length',.3048,'feet|foot|ft')
unit('length',.0254,'inches|inch|in')
unit('speed',1,'meters per second|metres per second|meter per second|m/s|mps')
unit('speed',1/3.6,'kilometers per hour|kilometres per hour|km/h|kph|kmph|km per hour')
unit('speed',.3048,'feet per second|ft/s|fps')
unit('speed',.44704,'miles per hour|mph|mi/h')
unit('speed',1852/3600,'knots|knot|kn')
unit('temperature',1,'Celsius|celsius|c|°c')
unit('temperature',5/9,'Fahrenheit|fahrenheit|f|°f',-32*5/9)
unit('temperature',1,'kelvin|kelvins|k',-273.15)
unit('mass',1,'kilograms|kilogram|kg|kilos')
unit('mass',.001,'grams|gram|g')
unit('mass',.45359237,'pounds|pound|lbs|lb')
unit('mass',.028349523125,'ounces|ounce|oz')
unit('energy',1,'joules|joule|j')
unit('energy',1000,'kilojoules|kilojoule|kj')
unit('energy',3600,'watt hours|watt hour|wh')
unit('energy',3600000,'kilowatt hours|kilowatt hour|kwh')
unit('pressure',1,'pascals|pascal|pa')
unit('pressure',1000,'kilopascals|kilopascal|kpa')
unit('pressure',100000,'bar|bars')
unit('pressure',101325,'atmospheres|atmosphere|atm')
unit('pressure',6894.757293168,'psi|pounds per square inch')
unit('angle',1,'radians|radian|rad')
unit('angle',Math.PI/180,'degrees|degree|deg|°')
for(const name of ['volt','amp','watt','ohm','hertz']){
  for(const [prefix,scale] of [['',1],['milli',.001],['micro',1e-6],['kilo',1000],['mega',1e6]] as const){
    const full=prefix+name
    unit(name,scale,full+(name==='hertz'?'':'s')+'|'+full)
  }
}

export function convertUnits(raw:string):string|null{
  const text=raw.trim().toLowerCase().replace(/[.!?]+$/,'').replace(/\bdegrees? (?=celsius|fahrenheit|[cf]\b)/g,'').replace(/\s+/g,' ')
  const m=/^(?:(?:convert|what is|how much is) )?([+-]?(?:\d+(?:\.\d+)?|\.\d+)) *(.+?) (?:in|to|into) (.+)$/.exec(text)
  if(!m)return null
  const from=units.get(m[2]),to=units.get(m[3])
  if(!from||!to)return null
  if(from.dimension!==to.dimension)return 'These units measure different quantities.'
  const base=Number(m[1])*from.scale+from.offset
  if(from.dimension==='temperature'&&base< -273.15000001)return 'That temperature is below absolute zero.'
  const result=(base-to.offset)/to.scale
  if(!Number.isFinite(result))return 'That number is too large.'
  const rounded=Number((from.dimension==='temperature'&&Math.abs(result)<1e-10?0:result).toPrecision(9))
  return m[1]+' '+from.label+' equals '+rounded+' '+to.label+'.'
}
