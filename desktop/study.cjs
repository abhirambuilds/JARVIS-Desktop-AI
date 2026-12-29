const {spawn}=require('node:child_process')
const path=require('node:path')
const fs=require('node:fs/promises')
const {app,desktopCapturer,screen,nativeImage}=require('electron')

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

async function readSelection(config,mode="--selection"){
  return readLocal(path.join(process.env.LOCALAPPDATA,'Jarvis/phase01/venv/Scripts/python.exe'),
    [path.join(__dirname,'../backend/selection.py'),mode,config])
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

async function snapshot(win,smoke,opts={}){
  if(smoke)throw Error('Screen capture disabled for tests')
  const maxSide=opts.maxSide||3840
  const target=screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const {width,height}=target.size
  const factor=Math.min(target.scaleFactor,maxSide/Math.max(width,height))
  const wasVisible=win.isVisible()
  if(wasVisible)win.hide()
  try{
    await new Promise(r=>setTimeout(r,260))
    const config=require('./privacy.cjs').configFile(app.getPath('userData'))
    const check=async()=>{
      const status=await readSelection(config,opts.windowOnly?'--foreground':'--display')
      if(status.blocked!==false)throw Error('Privacy Shield blocked capture. Minimize sensitive windows and try again.')
      return status
    }
    const active=await check()
    if(opts.windowOnly) {
      const [left,top,right,bottom]=active.bounds
      const w=right-left,h=bottom-top
      if(w<=0||h<=0)throw Error('No active window')
      const ratio=Math.min(1,maxSide/Math.max(w,h))
      const windows=await desktopCapturer.getSources({types:['window'],thumbnailSize:{
        width:Math.round(w*ratio),height:Math.round(h*ratio)}})
      const match=windows.find(source=>source.id.split(':')[1]===String(active.hwnd))
      if(!match||match.thumbnail.isEmpty())throw Error('Could not read the active window')
      if((await check()).hwnd!==active.hwnd)throw Error('Active window changed. Try again.')
      return match.thumbnail.toDataURL()
    }
    const sources=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{
      width:Math.round(width*factor),height:Math.round(height*factor)}})
    const source=sources.find(s=>s.display_id===String(target.id))??(sources.length===1?sources[0]:null)
    if(!source||source.thumbnail.isEmpty())throw Error('Display unavailable')
    await check()
    return source.thumbnail.toDataURL()
  }finally{
    if(!win.isDestroyed()){if(opts.windowOnly)win.showInactive();else {win.show();win.focus()}}
  }
}
module.exports={readCrop,readSelection,snapshot}
