const {spawn}=require('node:child_process')
const path=require('node:path')
const fs=require('node:fs/promises')
const {desktopCapturer,screen,nativeImage}=require('electron')

function readLocal(exe,args,input=''){
  return new Promise((resolve,reject)=>{
    const proc=spawn(exe,args,{windowsHide:true,timeout:12000,stdio:['pipe','pipe','ignore']})
    let result=''
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data',chunk=>{result+=chunk})
    proc.on('error',reject)
    proc.stdin.on('error',()=>{})
    proc.stdin.end(input)
    proc.on('close',code=>{
      try{
        if(code!==0)throw Error()
        resolve(JSON.parse(result.replace(/^\uFEFF/,'').trim()))
      }catch{reject(Error('Local text recognition unavailable. Check Windows language settings.'))}
    })
  })
}

async function readSelection(){
  return readLocal(path.join(process.env.LOCALAPPDATA,'Jarvis/phase01/venv/Scripts/python.exe'),
    [path.join(__dirname,'../backend/selection.py')])
}

async function readCrop(data){
  if(typeof data!=='string'||data.length>16000000||!data.startsWith('data:image/png;base64,'))throw Error('Bad image')
  const bytes=Buffer.from(data.slice(22),'base64')
  if(bytes.length<24 || bytes.readUInt32BE(16)>3600 || bytes.readUInt32BE(20)>3600 ||
      nativeImage.createFromBuffer(bytes).isEmpty())throw Error('Invalid crop')
  const code=await fs.readFile(path.join(__dirname,'../scripts/read_crop.ps1'),'utf8')
  return readLocal(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',code],bytes.toString('base64')+'\n')
}

async function snapshot(win,smoke){
  if(smoke)throw Error('Screen capture disabled for tests')
  const target=screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const {width,height}=target.size
  const factor=Math.min(target.scaleFactor,3840/Math.max(width,height))
  win.hide()
  try{
    await new Promise(r=>setTimeout(r,300))
    const sources=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{
      width:Math.round(width*factor),height:Math.round(height*factor)}})
    const source=sources.find(s=>s.display_id===String(target.id))??(sources.length===1?sources[0]:null)
    if(!source||source.thumbnail.isEmpty())throw Error('Display unavailable')
    return source.thumbnail.toDataURL()
  }finally{
    if(!win.isDestroyed()){win.show();win.focus()}
  }
}
module.exports={readCrop,readSelection,snapshot}
