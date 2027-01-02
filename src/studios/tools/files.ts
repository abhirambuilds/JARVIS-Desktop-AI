export type Entry = {path:string; file:File; size:number; hash:string}
export type Snapshot = {entries:Entry[]; skipped:number; duplicates:string[][]; savings:number}
const limit = 16*1024*1024
export async function scanFolder(files:File[], ignore:string[], signal:AbortSignal,
    progress:(n:number)=>void=()=>{}):Promise<Snapshot> {
  signal.throwIfAborted()
  if(files.length>5000) throw Error('Choose a smaller folder (up to 5000 files).')
  const entries:Entry[]=[]
  const groups=new Map<string,Entry[]>()
  let bytes=0, skipped=0
  const paths=new Set<string>()
  for (const file of files) {
    signal.throwIfAborted()
    const path = file.webkitRelativePath?.split('/').slice(1).join('/') || file.name
    if(path.split('/').some(p=>ignore.includes(p))) continue
    if(file.size>limit) {skipped++;continue}
    if(paths.has(path)) throw Error('Duplicate relative paths. Choose a single folder.')
    paths.add(path)
    bytes+=file.size
    if(bytes>256*1024*1024) throw Error('Choose a smaller folder or ignore more names (256 MiB per scan).')
    const data=await file.arrayBuffer()
    signal.throwIfAborted()
    const digest=await crypto.subtle.digest('SHA-256',data)
    const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
    const item={file,path,hash,size:file.size}
    entries.push(item)
    const bucket=groups.get(hash) ?? []
    bucket.push(item)
    groups.set(hash,bucket)
    if(entries.length%25===0) progress(entries.length)
  }
  let savings=0
  const duplicates:string[][]=[]
  for(const matches of groups.values()){
    if(matches.length<2) continue
    signal.throwIfAborted()
    const ref=new Uint8Array(await matches[0].file.arrayBuffer())
    for (const m of matches.slice(1)) {
      signal.throwIfAborted()
      const other=new Uint8Array(await m.file.arrayBuffer())
      if(ref.length!==other.length) throw Error('File changed during the scan. Try again.')
      for(let i=0;i<ref.length;i++) if(ref[i]!==other[i]) throw Error('Could not confirm matching bytes. Try again.')
    }
    duplicates.push(matches.map(m=>m.path))
    savings+=ref.length*(matches.length-1)
  }
  signal.throwIfAborted()
  return {entries,skipped,duplicates,savings}
}

export async function peekText(file:File){
  const bytes=new Uint8Array(await file.slice(0,65536).arrayBuffer())
  if(bytes.includes(0))throw Error('Binary content. Choose a UTF-8 text file.')
  const truncated=file.size>bytes.length
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes,{stream:truncated})+(truncated?'\n… preview limited to 64 KiB':'')
}
