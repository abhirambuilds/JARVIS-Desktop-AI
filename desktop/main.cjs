const { app, Tray, Menu, nativeImage, screen, BrowserWindow, dialog, globalShortcut, ipcMain, session, shell } = require('electron')
const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const path = require('node:path')
const fs = require('node:fs/promises')
const { mkdirSync } = require('node:fs')

const demo=process.argv.includes('--demo-check')
const smoke = demo||process.argv.includes('--smoke')
if(demo)process.env.JARVIS_READER_ONLY='1'
if (smoke) {
  const profile = path.join(app.getPath('temp'), 'jarvis-bench-smoke')
  mkdirSync(profile, {recursive:true})
  app.setPath('userData', profile)
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
}
const pickerKey=require('node:crypto').randomBytes(32).toString('hex')
let backend, win, service, quitting = false
const standby = process.argv.includes('--standby')
let tray, previousBounds, overlayState, capsuleState
let deskReady = false
let pendingLaunch = process.argv.includes('--hands-free') ? 'listen' : (!standby && !smoke ? 'autostart' : undefined)
let focusTimer
const root = path.resolve(__dirname, '..')
const DEFAULT_AVG_BOOT_MS = 4800

async function readAvgBootMs() {
  try {
    const raw = JSON.parse(await fs.readFile(path.join(app.getPath('userData'), 'boot-stats.json'), 'utf8'))
    const samples = Array.isArray(raw?.samples) ? raw.samples.filter(n => Number.isFinite(n) && n > 500 && n < 45000) : []
    if (!samples.length) return DEFAULT_AVG_BOOT_MS
    return Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
  } catch { return DEFAULT_AVG_BOOT_MS }
}

async function recordBootMs(ms) {
  if (smoke || !Number.isFinite(ms) || ms < 500 || ms > 45000) return
  try {
    const file = path.join(app.getPath('userData'), 'boot-stats.json')
    const raw = JSON.parse(await fs.readFile(file, 'utf8').catch(() => '{}'))
    const samples = Array.isArray(raw?.samples) ? raw.samples.filter(n => Number.isFinite(n) && n > 500 && n < 45000) : []
    samples.push(Math.round(ms))
    await fs.writeFile(file, JSON.stringify({samples: samples.slice(-10), avgMs: Math.round(samples.slice(-10).reduce((a, b) => a + b, 0) / Math.min(samples.length, 10))}))
  } catch {}
}

function setBootStage(label, pct, step) {
  if (!win || win.isDestroyed() || standby || smoke) return
  void win.webContents.executeJavaScript(`window.__bootStage?.(${JSON.stringify(label)},${Number(pct)},${Number(step)})`, true).catch(() => {})
}

function foreground() {
  if (smoke && process.env.JARVIS_VOICE_ONLY) return
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  // A voice wake can arrive while another program owns the foreground.
  if (!win.isAlwaysOnTop() || focusTimer) {
    clearTimeout(focusTimer)
    win.setAlwaysOnTop(true)
    focusTimer = setTimeout(() => {
      focusTimer = undefined
      if (!win.isDestroyed() && !previousBounds && !overlayState && !capsuleState) win.setAlwaysOnTop(false)
    }, 650)
  }
  win.show()
  win.moveTop()
  win.focus()
  win.webContents.send('desk-state','visible')
}

function handleLaunch(mode) {
  if (!deskReady || !win || win.isDestroyed()) {
    pendingLaunch = mode
    return
  }
  if (mode === 'show') return showFromTray()
  if (mode !== 'arm') foreground()
  ensureTray()
  win.webContents.send('desk-state', mode)
}

const login={path:process.execPath,args:[root,'--standby'],name:'JARVIS Hands Free'}

function loginEnabled(){
  const settings=app.getLoginItemSettings(login)
  return (settings.launchItems ?? []).some(item=>item.name===login.name && item.scope==='user' &&
    item.enabled && item.path===login.path && item.args?.[0]===root)
}

function showFromTray(){
  const hidden=!win.isVisible() || win.isMinimized()
  if(hidden)win.webContents.send('desk-state','reopen')
  foreground()
}

function jarvisIcon(small=false) {
  // Vite copies public/identity into dist, which also ships in the Windows build.
  for (const dir of ['dist','public']) {
    const icon=nativeImage.createFromPath(path.join(root,dir,'identity',small?'jarvis-tray.png':'jarvis.ico'))
    if (!icon.isEmpty()) return icon
  }
  // Keep the tray usable when recovering from an incomplete installation.
  const pixels = Buffer.alloc(32*32*4)
  for(let i=0;i<1024;i++){
    const d=Math.hypot(i%32-15.5,Math.floor(i/32)-15.5)
    if(d<15) pixels.writeUInt32LE(d<5 || d>12 ? 0xff63efff : 0xff071b34,i*4)
  }
  return nativeImage.createFromBitmap(pixels,{width:32,height:32})
}

function ensureTray() {
  if (tray || (smoke && !process.argv.includes('--standby'))) return
  tray=new Tray(jarvisIcon(true))
  tray.setToolTip('JARVIS · Local wake listener')
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'Show JARVIS',click:showFromTray},
    {label:'Mute and show',click:()=>{foreground();win.webContents.send('desk-state','mute')}},
    {label:'Start listening at Windows sign-in',type:'checkbox',
      checked:loginEnabled(),
      click:item=>app.setLoginItemSettings({...login,openAtLogin:item.checked})},
    {label:'Quit JARVIS',click:()=>app.quit()},
  ]))
  tray.on('click',showFromTray)
}

function startService() {
  const python = require('./runtime.cjs')
  backend = spawn(python, ['-u', 'backend/server.py'], { cwd: root, windowsHide: true,
    env: {...process.env, PYTHONDONTWRITEBYTECODE:'1', JARVIS_PICKER_KEY:pickerKey,
      JARVIS_INDEX_DB:path.join(app.getPath('userData'),'local-index.sqlite3'),
      JARVIS_MEMORY_FILE:path.join(app.getPath('userData'),'personal-memory.json'),
      JARVIS_PRIVACY_FILE:require('./privacy.cjs').configFile(app.getPath('userData')), JARVIS_PARENT: String(process.pid), JARVIS_ACTION_PREVIEW:smoke?'1':'0'}, stdio: ['ignore','pipe','pipe'] })
  backend.stderr.pipe(process.stderr)
  return new Promise((resolve, reject) => {
    let settled = false
    const reader = createInterface({ input: backend.stdout })
    const timeout = setTimeout(() => {
      if (settled) return
      settled = true
      reader.close()
      try { backend.kill() } catch {}
      reject(Error('Local service timed out'))
    }, 45000)
    backend.once('error', error => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      reader.close()
      reject(error)
    })
    backend.on('exit', () => {
      clearTimeout(timeout)
      reader.close()
      if (!settled) {
        settled = true
        reject(Error('Could not start the Python service. Run Setup.cmd.'))
      } else if (!quitting && win) {
        fail(Error('The local service stopped. Please restart JARVIS.'))
      }
    })
    reader.on('line', line => {
      if (!settled && /^http:\/\/127\.0\.0\.1:\d+\/#[-\w]+$/.test(line)) {
        settled = true
        clearTimeout(timeout)
        reader.close()
        resolve(line)
      }
    })
  })
}
function fail(error) {
  if (!smoke) dialog.showErrorBox('JARVIS', error.message)
  else console.error(error)
  process.exitCode = 1
  app.quit()
}

async function start() {
  const bootStartedAt = performance.now()
  const avgBootMs = smoke || standby ? DEFAULT_AVG_BOOT_MS : await readAvgBootMs()
  // Open the animated holographic loading screen instantly on normal launch so users never wait on a blank desktop.
  win = new BrowserWindow({
    icon: jarvisIcon(),
    width: 1370, height: 960, minWidth: 980, minHeight: 680,
    show: !standby && !(smoke && (process.env.JARVIS_VOICE_ONLY || process.env.JARVIS_HALO_ONLY)),
    backgroundColor: '#020814', autoHideMenuBar: true, title: 'JARVIS',
    webPreferences: { additionalArguments: standby ? ['--jarvis-listener'] : [], backgroundThrottling: false, preload: path.join(__dirname, 'preload.cjs'), sandbox: true,
      contextIsolation: true, nodeIntegration: false }
  })
  win.removeMenu()
  if (standby) ensureTray()
  if (!standby && !smoke) {
    await win.loadFile(path.join(__dirname, 'boot.html'), {query: {avg: String(avgBootMs)}})
    setBootStage('Starting local Python engine…', 18, 0)
  }
  const url = await startService()
  service = new URL(url)
  const origin = new URL(url).origin
  setBootStage('Local AI online · Warming voice & interface…', 82, 2)
  const trusted = contents => contents && contents === win?.webContents &&
    contents.getURL().startsWith(origin + '/')
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((contents, permission, allow) =>
    allow(trusted(contents) && permission === 'media'))
  ses.setPermissionCheckHandler((contents, permission) => trusted(contents) && permission === 'media')
  ses.webRequest.onHeadersReceived((details, done) => {
    const policy = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; " +
      "style-src 'self' 'unsafe-inline'; connect-src 'self' " + origin.replace('http:', 'ws:') + "; img-src 'self' data:; media-src 'self' blob:"
    done({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [policy] } })
  })
  const study=require('./study.cjs')
  const privacy=require('./privacy.cjs')
  const checkFrame=event=>{
    if(!trusted(event.sender)||event.senderFrame!==win.webContents.mainFrame)throw Error('Invalid request')
  }
  // The loopback port changes every launch. Keep the consented geometry profile
  // under the local Electron user profile, outside the web origin and repository.
  const profileFile=path.join(app.getPath('userData'),'gesture-profile.dat')
  const disk=require('node:fs')
  const {safeStorage}=require('electron')
  let mockProfile=null
  ipcMain.on('gesture-profile',(event,op,data)=>{
    try {
      checkFrame(event)
      if(op==='read'){
        if(!smoke && (!safeStorage.isEncryptionAvailable() || !disk.existsSync(profileFile))){event.returnValue=null;return}
        event.returnValue=smoke?mockProfile:safeStorage.decryptString(disk.readFileSync(profileFile))
        return
      }
      if(op==='delete'){
        if(smoke)mockProfile=null
        else disk.rmSync(profileFile,{force:true})
      }else if(op==='save'){
        if(typeof data!=='string'||data.length>16000000)throw Error()
        const profile=JSON.parse(data)
        if(profile?.consent?.granted!==true||profile.consent.scope!=='local-features-only'||!Array.isArray(profile.sessions))throw Error()
        if(smoke)mockProfile=data
        else {
          if(!safeStorage.isEncryptionAvailable())throw Error('Encryption unavailable')
          disk.writeFileSync(profileFile+'.tmp',safeStorage.encryptString(data))
          disk.renameSync(profileFile+'.tmp',profileFile)
        }
      }else throw Error()
      event.returnValue=true
    }catch{event.returnValue=null}
  })
  const memoryFile=path.join(app.getPath('userData'),'memory-store.dat')
  let mockMemory='{}'
  ipcMain.on('memory-store',(event,op,data)=>{
    try{
      checkFrame(event)
      if(op==='read'){
        if(!smoke && (!safeStorage.isEncryptionAvailable() || !disk.existsSync(memoryFile))){event.returnValue='{}';return}
        event.returnValue=smoke?mockMemory:safeStorage.decryptString(disk.readFileSync(memoryFile))
        return
      }
      if(op==='delete'){
        if(smoke)mockMemory='{}'
        else disk.rmSync(memoryFile,{force:true})
      }else if(op==='save'){
        if(typeof data!=='string'||data.length>2000000)throw Error()
        JSON.parse(data)
        if(smoke)mockMemory=data
        else{
          if(!safeStorage.isEncryptionAvailable())throw Error('Encryption unavailable')
          disk.writeFileSync(memoryFile+'.tmp',safeStorage.encryptString(data))
          disk.renameSync(memoryFile+'.tmp',memoryFile)
        }
      }else throw Error()
      event.returnValue=true
    }catch{event.returnValue=null}
  })
  let capturing=false
  ipcMain.handle('study-capture',async (event,opts)=>{
    checkFrame(event)
    const allowUnfocused=Boolean(opts && typeof opts==='object' && opts.unfocused===true)
    if(capturing || (!allowUnfocused && !win.isFocused()))throw Error('Focus JARVIS before capturing')
    capturing=true
    try{
      if(smoke && allowUnfocused && win.fixtureImage)return win.fixtureImage
      return await study.snapshot(win,smoke,allowUnfocused?{maxSide:1280,windowOnly:true}:{})
    }
    finally{capturing=false}
  })
  ipcMain.handle('privacy-get',event=>{
    checkFrame(event)
    return {defaultKeywords:privacy.DEFAULT_BLOCKED_KEYWORDS,...privacy.loadBlacklist(app.getPath('userData'))}
  })
  ipcMain.handle('privacy-set',(event,state)=>{
    checkFrame(event)
    return {defaultKeywords:privacy.DEFAULT_BLOCKED_KEYWORDS,...privacy.saveBlacklist(app.getPath('userData'),state)}
  })
  ipcMain.handle('doc-pick',async event=>{
    checkFrame(event)
    const fixture=smoke&&process.env.JARVIS_READER_ONLY&&win.readerFixture
    if(smoke&&!fixture)return null
    const result=fixture?{filePaths:[fixture]}:await dialog.showOpenDialog(win,{
      title:'Open PDF or PowerPoint (read-only)',
      properties:['openFile','dontAddToRecent'],
      filters:[{name:'PDF and PowerPoint',extensions:['pdf','pptx','pptm','ppt']}],
    })
    if(result.canceled||!result.filePaths[0])return null
    const file=result.filePaths[0]
    if (!/^[a-z]:[\\/]/i.test(file)) throw Error('Choose a local drive.')
    const sig=require('node:crypto').createHmac('sha256',pickerKey).update(file).digest('hex')
    // Register with the authenticated loopback backend so renderer gets only an opaque grantId.
    const res=await fetch(service.origin+'/docs/open',{
      method:'POST',
      headers:{Origin:service.origin,Authorization:'Bearer '+service.hash.slice(1),'Content-Type':'application/json'},
      body:JSON.stringify({path:sig+':'+file}),
    })
    const data=await res.json()
    if(!res.ok)throw Error(data.detail||'Could not open selected document.')
    return data
  })
  ipcMain.handle('office-pick-preview',async event=>{
    checkFrame(event)
    if(smoke)return null
    const result=await dialog.showOpenDialog(win,{
      title:'Preview local file (read-only / safe copy)',
      properties:['openFile','dontAddToRecent'],
      filters:[{name:'Documents & Data',extensions:['csv','tsv','xlsx','json','txt','md']}],
    })
    if(result.canceled||!result.filePaths[0])return null
    const file=result.filePaths[0]
    if (!/^[a-z]:[\\/]/i.test(file)) throw Error('Choose a local drive.')
    const sig=require('node:crypto').createHmac('sha256',pickerKey).update(file).digest('hex')
    return sig+':'+file
  })
  capsuleState=null
  ipcMain.handle('capsule-overlay',(event,on,expanded=false)=>{
    checkFrame(event)
    if(typeof on!=='boolean')throw Error('Invalid request')
    if(on){
      if(!capsuleState){
        capsuleState={bounds:win.getNormalBounds(),minimum:win.getMinimumSize(),top:win.isAlwaysOnTop(),
          maximized:win.isMaximized(),fullscreen:win.isFullScreen()}
        if(capsuleState.fullscreen)win.setFullScreen(false)
        if(capsuleState.maximized)win.unmaximize()
      }
      const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
      const width=Math.min(580,area.width)
      const height=expanded?Math.min(340,area.height):Math.min(96,area.height)
      win.setMinimumSize(420,86)
      win.setBounds({x:area.x+Math.round((area.width-width)/2),y:area.y+14,width,height})
      win.setAlwaysOnTop(true)
    }else if(capsuleState){
      const saved=capsuleState
      capsuleState=null
      win.setAlwaysOnTop(saved.top)
      win.setMinimumSize(...saved.minimum)
      win.setBounds(saved.bounds)
      if(saved.maximized)win.maximize()
      if(saved.fullscreen)win.setFullScreen(true)
    }
  })
  ipcMain.handle('save-photo',async (event,dataUrl)=>{
    checkFrame(event)
    if(smoke)return {saved:true,path:'JARVIS-photo-simulated.png'}
    if(typeof dataUrl!=='string'||dataUrl.length>16000000||!dataUrl.startsWith('data:image/png;base64,'))
      throw Error('Invalid photo payload')
    const bytes=Buffer.from(dataUrl.slice(22),'base64')
    if(bytes.length<33||!bytes.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])))
      throw Error('Expected PNG photo')
    const folder=path.join(app.getPath('pictures'),'JARVIS')
    await fs.mkdir(folder,{recursive:true})
    const stamp=new Date().toISOString().replace(/[:.]/g,'-')
    const filePath=path.join(folder,`photo-${stamp}.png`)
    await fs.writeFile(filePath,bytes)
    return {saved:true,fileName:path.basename(filePath),path:filePath}
  })
  ipcMain.handle('study-ocr',(event,data)=>{checkFrame(event);return study.readCrop(data)})
  let pendingShortcut = false
  ipcMain.on('desk-ready', event => {
    if (!trusted(event.sender) || event.senderFrame !== win.webContents.mainFrame) return
    deskReady = true
    if (pendingShortcut) {
      pendingShortcut = false
      foreground()
      win.webContents.send('voice-shortcut')
    }
    if (pendingLaunch !== undefined) {
      const mode = pendingLaunch
      pendingLaunch = undefined
      handleLaunch(mode)
    }
  })
  ipcMain.handle('quit-assistant', event => {
    if (!trusted(event.sender) || event.senderFrame !== win.webContents.mainFrame) throw Error('Invalid request')
    if (!smoke) app.quit()
  })
  ipcMain.handle('desk-visibility',(event,visible)=>{
    if (!trusted(event.sender) || event.senderFrame!==win.webContents.mainFrame || typeof visible!=='boolean')
      throw Error('Invalid window request')
    if (visible) foreground()
    else {
      ensureTray()
      win.hide()
    }
  })
  win.on('close',event=>{
    if (!quitting && !smoke && tray && deskReady && !win.webContents.isCrashed()){
      event.preventDefault()
      win.webContents.send('desk-state','background')
    }
  })
  win.on('minimize', () => win.webContents.send('minimize'))
  win.webContents.setWindowOpenHandler(() => ({action:'deny'}))
  win.webContents.on('will-navigate', e => e.preventDefault())
  const motionPath = path.join(app.getPath('userData'), 'reduced-motion.txt')
  const savedMotion = smoke ? '' : await fs.readFile(motionPath, 'utf8').catch(() => '')
  let reducedMotion = savedMotion === '' ? null : savedMotion === 'true'
  let savingMotion = Promise.resolve()
  ipcMain.handle('read-reduced-motion', event => {
    if (!trusted(event.sender)) throw Error('Invalid request')
    return reducedMotion
  })
  ipcMain.handle('write-reduced-motion', (event, enabled) => {
    if (!trusted(event.sender) || typeof enabled !== 'boolean') throw Error('Invalid request')
    reducedMotion = enabled
    if (smoke) return
    const save = savingMotion.then(() => fs.writeFile(motionPath, String(enabled)))
    savingMotion = save.catch(() => {})
    return save
  })
  ipcMain.handle('routine-open',async(event,id,input)=>{
    if(!trusted(event.sender)||event.senderFrame!==win.webContents.mainFrame||smoke)
      throw Error('Unavailable')
    if(['explorer-open-folder','explorer-locate-file','vscode-open-workspace'].includes(id)){
      const file=id==='explorer-locate-file'
      const result=await dialog.showOpenDialog(win,{properties:[file?'openFile':'openDirectory']})
      if(result.canceled||!result.filePaths.length)return 'Cancelled'
      const [picked]=result.filePaths
      if(file)shell.showItemInFolder(picked)
      else if(id==='vscode-open-workspace'){
        const exe=path.join(process.env.LOCALAPPDATA,'Programs','Microsoft VS Code','Code.exe')
        await fs.access(exe)
        await new Promise((resolve,reject)=>{
          const proc=spawn(exe,['--new-window',picked],{shell:false,stdio:'ignore',windowsHide:true})
          proc.once('error',reject)
          proc.once('spawn',()=>{proc.unref();resolve()})
        })
      }else if(await shell.openPath(picked))throw Error('Folder unavailable')
      return 'Requested the selected item. Check the destination window.'
    }
    await shell.openExternal(require('./routine-target.cjs').routineTarget(id,input))
    return 'Opened in your default browser. Verify the account and finish there.'
  })
  ipcMain.handle('task-handoff', async (event, decision) => {
    if (!trusted(event.sender) || event.senderFrame !== win.webContents.mainFrame)
      throw Error('Task unavailable')
    // Only the service can supply the immutable, single-use reviewed payload.
    const result=await fetch(service.origin+'/voice/decision',{
      method:'POST',headers:{Origin:service.origin,Authorization:'Bearer '+service.hash.slice(1)},
      body:JSON.stringify({id:decision.id,text:decision.text}),
    })
    if(!result.ok)throw Error('Review expired')
    const {task,message}=await result.json()
    if(!task)return message
    if(smoke)return 'Simulated handoff to '+task.service+'.'
    if (!task || typeof task.content !== 'string' || !task.content.trim() || task.content.length > 800)
      throw Error('Invalid task')
    const {service:destination,content,recipient,subject} = task
    let url
    if (destination === 'ChatGPT' || destination === 'Claude') {
      url=new URL(destination==='ChatGPT'?'https://chatgpt.com/':'https://claude.ai/new')
      // Only the fixed destination enters browser history. The owner pastes manually.
      const {clipboard}=require('electron')
      clipboard.writeText(content)
      if(clipboard.readText().replace(/\r\n/g,'\n')!==content.replace(/\r\n/g,'\n'))
        return 'Clipboard changed. Nothing submitted.'
      try {await shell.openExternal(url.href)}
      catch {return 'Prompt copied. Could not open '+destination+'. Nothing submitted.'}
      return 'Copied to your clipboard. Check the account, paste and submit in '+destination+'.'
    } else if (destination === 'Gmail' && typeof recipient==='string' && /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(recipient)
        && typeof subject==='string' && subject.length<=400) {
      url=new URL('https://mail.google.com/mail/')
      url.search=new URLSearchParams({view:'cm',fs:'1',to:recipient,su:subject,body:content}).toString()
      for(const key of ['cc','bcc']){
        if(task[key]===undefined)continue
        if(typeof task[key]!=='string'||!/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(task[key]))throw Error('Invalid copy recipient')
        url.searchParams.set(key,task[key])
      }
    } else if (destination==='WhatsApp' && typeof recipient==='string' && /^[1-9]\d{7,14}$/.test(recipient)) {
      url=new URL('https://wa.me/'+recipient)
      url.searchParams.set('text', content)
    } else throw Error('Invalid destination')
    await shell.openExternal(url.href)
    return 'Opening your draft. Review and send in '+destination+'.'
  })
  ipcMain.handle('study-file', async event => {
    if (!trusted(event.sender) || event.senderFrame !== win.webContents.mainFrame || smoke)
      throw Error('Study picker unavailable')
    const extensions = ['pdf','ppt','pptx']
    const result = await dialog.showOpenDialog(win, {
      title:'Open study material', properties:['openFile','dontAddToRecent'],
      filters:[{name:'PDF and PowerPoint',extensions}],
    })
    if (result.canceled) return 'No file selected.'
    const file = result.filePaths[0]
    if (!file || !extensions.includes(path.extname(file).slice(1).toLowerCase()))
      return 'Choose a PDF or a PowerPoint presentation.'
    const error = await shell.openPath(file)
    if (!error) {
      await fetch(service.origin+'/voice/study-window',{
        method:'POST',headers:{Origin:service.origin,Authorization:'Bearer '+service.hash.slice(1)},
        body:path.basename(file),
      })
    }
    return error ? 'Windows could not open that document.' : 'Opening your study material.'
  })
  ipcMain.handle('save-drawing',async(event,data)=>{
    checkFrame(event)
    if(typeof data!=='string'||data.length>24000000||!data.startsWith('data:image/png;base64,'))throw Error('Invalid drawing')
    const bytes=Buffer.from(data.slice(22),'base64')
    if(bytes.length<33||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Expected PNG')
    if(smoke)return 'Simulated PNG export'
    const folder=path.join(app.getPath('pictures'),'JARVIS')
    await fs.mkdir(folder,{recursive:true})
    const file='Halo-'+Date.now()+'.png'
    await fs.writeFile(path.join(folder,file),bytes,{flag:'wx'})
    return 'Saved to Pictures / JARVIS / '+file
  })
  const overlays=new Set()
  function overlay(event,on,kind){
    checkFrame(event)
    if(typeof on!=='boolean')throw Error('Invalid request')
    if(on)overlays.add(kind)
    else overlays.delete(kind)
    if(overlays.size){
      if(!overlayState){
        overlayState={bounds:win.getNormalBounds(),minimum:win.getMinimumSize(),top:win.isAlwaysOnTop(),
          maximized:win.isMaximized(),fullscreen:win.isFullScreen()}
        if(overlayState.fullscreen)win.setFullScreen(false)
        if(overlayState.maximized)win.unmaximize()
      }
      const remote=!overlays.has('study')
      const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
      const width=Math.min(remote?360:490,area.width), height=Math.min(remote?236:446,area.height)
      const relinquish=remote && win.isVisible() && win.isFocused()
      if(relinquish)win.hide()
      clearTimeout(focusTimer)
      focusTimer=undefined
      win.setMinimumSize(320,200)
      win.setBounds({x:area.x+Math.max(0,area.width-width-14),y:area.y+12,width,height})
      win.setAlwaysOnTop(true,'screen-saver')
      if(relinquish)win.showInactive()
    }else if(overlayState){
      const saved=overlayState
      overlayState=null
      win.setAlwaysOnTop(saved.top)
      win.setMinimumSize(...saved.minimum)
      win.setBounds(saved.bounds)
      if(saved.maximized)win.maximize()
      if(saved.fullscreen)win.setFullScreen(true)
      if(kind==='gesture' && win.isVisible())win.focus()
    }
  }
  ipcMain.handle('study-overlay',(event,on)=>overlay(event,on,'study'))
  ipcMain.handle('gesture-overlay',(event,on)=>overlay(event,on,'gesture'))
  ipcMain.handle('compact', (event, compact) => {
    if (!trusted(event.sender) || typeof compact !== 'boolean') throw Error('Invalid request')
    if (compact) {
      previousBounds = win.getBounds()
      win.setMinimumSize(480, 380)
      win.setSize(620, 460)
      win.setAlwaysOnTop(true)
    } else {
      win.setAlwaysOnTop(false)
      win.setMinimumSize(980, 680)
      if (previousBounds) win.setBounds(previousBounds)
      previousBounds = undefined
    }
  })
  ipcMain.handle('fullscreen', (event, enabled) => {
    if (!trusted(event.sender) || typeof enabled !== 'boolean') throw Error('Invalid request')
    win.setFullScreen(enabled)
  })
  ipcMain.handle('report', async (event, data) => {
    if (!trusted(event.sender) || typeof data !== 'string') throw Error('Invalid report')
    let parsed
    try { parsed = JSON.parse(data) } catch { throw Error('Invalid report') }
    const routingReport = parsed?.phase === 4
    if (smoke && !routingReport) data = JSON.stringify({...parsed, devices:'Simulated camera and microphone'},null,2)
    const result = smoke ? {filePath:path.join(root,'tmp',routingReport?'routing-smoke.json':'smoke.json')} :
      await dialog.showSaveDialog(win, {title:'Export comparison', defaultPath:
        path.join(app.getPath('documents'), (routingReport?'Jarvis-routing-':'Jarvis-') + Date.now() + '.json'),
        filters:[{name:'Benchmark report',extensions:['json']}]})
    if (!result.filePath) return false
    await fs.writeFile(result.filePath, data, 'utf8')
    return true
  })
  if (smoke) {
    win.webContents.setAudioMuted(true)
    win.setTitle('JARVIS · Automated test with simulated microphone')
    win.webContents.on('console-message', (details) => console.log(details.message))
    if(!demo)await fs.mkdir(path.join(root,'tmp'), {recursive:true})
  }
  await win.loadURL(url)
  if (!standby && !smoke) void recordBootMs(performance.now() - bootStartedAt)
  if (!smoke) {
    const selected=globalShortcut.register('Ctrl+Shift+U',async()=>{
      if(!deskReady || !win || win.isDestroyed() || !trusted(win.webContents))return
      const payload=await study.readSelection(privacy.configFile(app.getPath('userData'))).catch(()=>({}))
      if(!win || win.isDestroyed())return
      foreground()
      win.webContents.send('study-selection',payload)
    })
    if(!selected)console.warn('Study shortcut unavailable. Use Study screen.')
    else app.once('will-quit',()=>globalShortcut.unregister('Ctrl+Shift+U'))
    const registered = globalShortcut.register('Ctrl+Shift+J', () => {
      if (!deskReady || !win || win.isDestroyed()) {
        pendingShortcut = true
        return
      }
      foreground()
      win.webContents.send('voice-shortcut')
    })
    if (registered) app.once('will-quit', () => globalShortcut.unregister('Ctrl+Shift+J'))
    else console.warn('JARVIS could not register Ctrl+Shift+J.')
  }
  if (smoke) {
    const test = process.env.JARVIS_STUDIOS_ONLY ? '../tests/studios-smoke.cjs' : process.env.JARVIS_READER_ONLY ? '../tests/reader-smoke.cjs' : process.env.JARVIS_MISSION_ONLY ? '../tests/mission-smoke.cjs' : process.env.JARVIS_STUDY_ONLY ? '../tests/study-smoke.cjs' : process.env.JARVIS_WORKSPACE_ONLY ? '../tests/workspace-smoke.cjs' : process.env.JARVIS_REVIEW_ONLY ? '../tests/review-smoke.cjs' : process.argv.includes('--standby') || process.argv.includes('--hands-free') ? '../tests/standby-smoke.cjs' :
      process.env.JARVIS_HALO_ONLY ? '../tests/halo-smoke.cjs' : process.env.JARVIS_VOICE_ONLY ? '../tests/voice-smoke.cjs' :
      process.env.JARVIS_ROUTING_ONLY ? '../tests/routing-smoke.cjs' : '../tests/smoke.cjs'
    if(demo)await require('../scripts/demo-check.cjs')(win,app,root)
    else await require(test)(win, app, root)
  }
}

app.on('before-quit', event => {
  clearTimeout(focusTimer)
  focusTimer = undefined
  if (tray) {
    tray.destroy()
    tray = undefined
  }
  if (quitting || !service || !backend || backend.exitCode !== null) {
    quitting = true
    return
  }
  event.preventDefault()
  quitting = true
  const killTimer = setTimeout(() => {
    try { backend.kill() } catch {}
  }, 4000)
  const exitTimer = setTimeout(() => app.exit(1), 6500)
  backend.once('exit', () => {
    clearTimeout(killTimer)
    clearTimeout(exitTimer)
    app.exit(process.exitCode || 0)
  })
  fetch(service.origin + '/shutdown', {
    method: 'POST', headers: {Authorization: 'Bearer ' + service.hash.slice(1)}
  }).catch(() => {
    try { backend.kill() } catch {}
  })
})
app.on('window-all-closed', () => app.quit())
// A secondary launch can exit before Electron's ready event.
if (process.argv.includes('--enable-wake-at-login') && !smoke) {
  app.whenReady().then(()=>{
    app.setLoginItemSettings({...login,openAtLogin:true})
    if(!loginEnabled())throw Error('Windows did not enable the wake listener.')
    app.exit(0)
  }).catch(error=>{console.error(error.message);app.exit(1)})
} else if (!app.requestSingleInstanceLock()) {
  if (smoke) console.error('Another test owns this profile. No checks ran.')
  app.exit(smoke ? 1 : 0)
}
else {
  app.on('second-instance', (_event,args) => {
    handleLaunch(args.includes('--standby') ? 'arm' : args.includes('--hands-free') ? 'listen' : 'show')
  })
  app.whenReady().then(start).catch(fail)
}
