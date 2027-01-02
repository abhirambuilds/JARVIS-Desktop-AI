// Return only a stable prefix of the cumulative stream, retaining whitespace
// so the next delta starts exactly where this clip ended.
export function speechPrefix(text:string, first:boolean):string {
  const boundary=text.match(first?/^[\s\S]{10,52}?[.!?;:,]\s+/:/^[\s\S]{10,94}?[.!?;:,]\s+/)?.[0]
  if(boundary)return boundary
  const words=first?text.match(/^(?:\s*\S+\s+){5,7}(?=\S)/)?.[0]
                   :text.match(/^(?:\s*\S+\s+){9,13}(?=\S)/)?.[0]
  if(!words)return ''
  return words.replace(/(?:a|an|the|to|of|in|on|at|for|and|or|but|with|is|are|was|were|that)\s+$/i,
    (tail,index)=>index>0 && /\s/.test(words[index-1])?'':tail)
}
