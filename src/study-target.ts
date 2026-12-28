import {cropBounds} from './crop.ts'

export type OCRLine={text:string;x:number;y:number;w:number;h:number}
export type Reading={text:string;lines:OCRLine[]}
type Point={x:number;y:number}

function tokens(value:string){
  return value.normalize('NFKC').toLowerCase().match(/[\p{L}\d]+/gu)??[]
}

// A pointer can be slightly off a baseline. Never silently choose between two plausible lines.
export function locateLine(lines:OCRLine[], hint:string|Point, width:number, height:number){
  const words=typeof hint==='string'?tokens(hint):[]
  const matches=lines.filter(line=>{
    if(!line.text.trim() || line.w<=0 || line.h<=0)return false
    if(typeof hint==='string'){
      const content=new Set(tokens(line.text))
      return words.length>0 && words.every(word=>content.has(word))
    }
    const padding=Math.max(4,line.h*.35)
    return hint.x>=line.x-padding && hint.x<=line.x+line.w+padding &&
      hint.y>=line.y-padding && hint.y<=line.y+line.h+padding
  })
  if(matches.length!==1)return {reason:matches.length?'Several lines match. Add another word or box one line.':'No clear match. Try another word or drag a box.'}
  const line=matches[0]
  const pad=Math.ceil(line.h*.18)
  const pick=cropBounds({x:line.x-pad,y:line.y-pad},{x:line.x+line.w+pad,y:line.y+line.h+pad},width,height)
  if(!pick)return {reason:'This line is too small. Zoom in and try again.'}
  return {pick,text:line.text}
}

// Use visible ink instead of relying on the OCR engine to recognize mathematical notation.
// A single straight edge or an unbroken block is insufficient evidence of a text row.
export function lineAtPoint(pixels:Uint8ClampedArray, width:number, height:number, point:Point){
  const x=Math.round(point.x), y=Math.round(point.y)
  if(x<0||y<0||x>=width||y>=height||pixels.length!==width*height*4)return null
  function transition(col:number,row:number){
    const i=(row*width+col)*4
    return Math.abs(pixels[i]-pixels[i-4])+Math.abs(pixels[i+1]-pixels[i-3])+Math.abs(pixels[i+2]-pixels[i-2])>115
  }
  const radius=Math.min(120,Math.max(48,Math.round(width*.09)))
  function hasInk(row:number){
    if(row<0||row>=height)return false
    let changes=0
    for(let col=Math.max(1,x-radius);col<Math.min(width,x+radius);col++){
      if(transition(col,row)&&++changes>=5)return true
    }
    return false
  }
  let baseline=y
  for(let d=0;d<12;d++){
    if(hasInk(y+d)){baseline=y+d;break}
    if(hasInk(y-d)){baseline=y-d;break}
    if(d===11)return null
  }
  let top=baseline,bottom=baseline
  while(top>0 && baseline-top<100 && (hasInk(top-1)||hasInk(top-2)))top--
  while(bottom<height-1 && bottom-baseline<100 && (hasInk(bottom+1)||hasInk(bottom+2)))bottom++
  const h=bottom-top+1
  if(h<6||h>100)return null
  const pad=Math.ceil(h*.35)
  function edge(direction:number){
    let lastInk=x
    const gap=Math.max(30,Math.round(h*2.3))
    for(let col=x;col>0&&col<width&&Math.abs(col-lastInk)<=gap;col+=direction){
      for(let row=top;row<=bottom;row++){
        if(transition(col,row)){lastInk=col;break}
      }
    }
    return lastInk
  }
  const left=edge(-1),right=edge(1)
  if(right-left<h*2)return null
  return cropBounds({x:left-pad,y:top-pad},{x:right+pad,y:bottom+pad},width,height)
}
