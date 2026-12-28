const { app, Tray, Menu, nativeImage, BrowserWindow, dialog, globalShortcut, ipcMain, session, shell } = require('electron')
const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const path = require('node:path')
const fs = require('node:fs/promises')
const { mkdirSync } = require('node:fs')

const smoke = process.argv.includes('--smoke')
if (smoke) {
  const profile = path.join(app.getPath('temp'), 'jarvis-bench-smoke')
  mkdirSync(profile, {recursive:true})
  app.setPath('userData', profile)
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
}
let backend, win, service, quitting = false
const standby = process.argv.includes('--standby')
let tray, previousBounds
let deskReady = false
let pendingLaunch = process.argv.includes('--hands-free') ? 'listen' : undefined
let focusTimer
const root = path.resolve(__dirname, '..')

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
      if (!win.isDestroyed() && !previousBounds) win.setAlwaysOnTop(false)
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
  if (mode !== 'arm') foreground()
  if (mode === 'show') return
  ensureTray()
  win.webContents.send('desk-state', mode)
}

function ensureTray() {
  if (tray || (smoke && !process.argv.includes('--standby'))) return
  const pixels = Buffer.alloc(32*32*4)
  for(let i=0;i<1024;i++){
    const d=Math.hypot(i%32-15.5,Math.floor(i/32)-15.5)
    if(d<15) pixels.writeUInt32LE(d<5 || d>12 ? 0xff63efff : 0xff071b34,i*4)
  }
  tray=new Tray(nativeImage.createFromBitmap(pixels,{width:32,height:32}))
  tray.setToolTip('JARVIS · Local wake listener')
  const login={path:process.execPath,args:[root,'--standby'],name:'JARVIS Hands Free'}
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'Show JARVIS',click:foreground},
    {label:'Mute and show',click:()=>{foreground();win.webContents.send('desk-state','mute')}},
    {label:'Start listening at Windows sign-in',type:'checkbox',
      checked:app.getLoginItemSettings(login).openAtLogin,
      click:item=>app.setLoginItemSettings({...login,openAtLogin:item.checked})},
    {label:'Quit JARVIS',click:()=>app.quit()},
  ]))
  tray.on('click',foreground)
}

function startService() {
  const python = path.join(process.env.LOCALAPPDATA, 'Jarvis', 'phase01', 'venv', 'Scripts', 'python.exe')
  backend = spawn(python, ['-u', 'backend/server.py'], { cwd: root, windowsHide: true,
    env: {...process.env, JARVIS_PARENT: String(process.pid), JARVIS_ACTION_PREVIEW:smoke?'1':'0'}, stdio: ['ignore','pipe','pipe'] })
  backend.stderr.pipe(process.stderr)
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Local service timed out')), 45000)
    backend.once('error', reject)
    backend.on('exit', () => {
      if (!quitting && win) fail(Error('The local service stopped. Please restart JARVIS.'))
      reject(Error('Could not start the Python service. Run Setup.cmd.'))
    })
    createInterface({ input: backend.stdout }).on('line', line => {
      if (/^http:\/\/127\.0\.0\.1:\d+\/#[-\w]+$/.test(line)) {
        clearTimeout(timeout)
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
  const url = await startService()
  service = new URL(url)
  const origin = new URL(url).origin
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
  win = new BrowserWindow({
    width: 1370, height: 960, minWidth: 980, minHeight: 680,
    show: !standby && !(smoke && (process.env.JARVIS_VOICE_ONLY || process.env.JARVIS_HALO_ONLY)),
    backgroundColor: '#080e16', autoHideMenuBar: true, title: 'JARVIS',
    webPreferences: { additionalArguments: standby ? ['--jarvis-listener'] : [], backgroundThrottling: false, preload: path.join(__dirname, 'preload.cjs'), sandbox: true,
      contextIsolation: true, nodeIntegration: false }
  })
  win.removeMenu()
  if (standby) ensureTray()
  ipcMain.on('desk-ready', event => {
    if (!trusted(event.sender) || event.senderFrame !== win.webContents.mainFrame) return
    deskReady = true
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
  ipcMain.handle('task-handoff', async (event, task) => {
    if (!trusted(event.sender) || event.senderFrame !== win.webContents.mainFrame || smoke)
      throw Error('Task unavailable')
    if (!task || typeof task.content !== 'string' || !task.content.trim() || task.content.length > 800)
      throw Error('Invalid task')
    const {service,content,recipient,subject} = task
    let url
    if (service === 'ChatGPT' || service === 'Claude') {
      url=new URL(service==='ChatGPT'?'https://chatgpt.com/':'https://claude.ai/new')
      url.searchParams.set('q', content)
    } else if (service === 'Gmail' && typeof recipient==='string' && /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(recipient)
        && typeof subject==='string' && subject.length<=400) {
      url=new URL('https://mail.google.com/mail/')
      url.search=new URLSearchParams({view:'cm',fs:'1',to:recipient,su:subject,body:content}).toString()
    } else if (service==='WhatsApp' && typeof recipient==='string' && /^[1-9]\d{7,14}$/.test(recipient)) {
      url=new URL('https://wa.me/'+recipient)
      url.searchParams.set('text', content)
    } else throw Error('Invalid destination')
    await shell.openExternal(url.href)
    return recipient ? 'Opening your draft. Review and send in '+service+'.' :
      'Opening '+service+' with your prompt. Check the chat for the result.'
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
        method:'POST',headers:{Authorization:'Bearer '+service.hash.slice(1)},
        body:path.basename(file),
      })
    }
    return error ? 'Windows could not open that document.' : 'Opening your study material.'
  })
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
    const routingReport = JSON.parse(data).phase === 4
    if (smoke && !routingReport) data = JSON.stringify({...JSON.parse(data), devices:'Simulated camera and microphone'},null,2)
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
    await fs.mkdir(path.join(root,'tmp'), {recursive:true})
  }
  await win.loadURL(url)
  if (!smoke) {
    const registered = globalShortcut.register('Ctrl+Shift+J', () => {
      foreground()
      win.webContents.send('voice-shortcut')
    })
    if (registered) app.once('will-quit', () => globalShortcut.unregister('Ctrl+Shift+J'))
    else console.warn('JARVIS could not register Ctrl+Shift+J.')
  }
  if (smoke) {
    const test = process.argv.includes('--standby') || process.argv.includes('--hands-free') ? '../tests/standby-smoke.cjs' :
      process.env.JARVIS_HALO_ONLY ? '../tests/halo-smoke.cjs' : process.env.JARVIS_VOICE_ONLY ? '../tests/voice-smoke.cjs' :
      process.env.JARVIS_ROUTING_ONLY ? '../tests/routing-smoke.cjs' : '../tests/smoke.cjs'
    await require(test)(win, app, root)
  }
}

app.on('before-quit', event => {
  if (quitting || !service || backend.exitCode !== null) return
  event.preventDefault()
  quitting = true
  const timer = setTimeout(() => app.exit(1), 10000)
  backend.once('exit', () => {
    clearTimeout(timer)
    app.exit(process.exitCode || 0)
  })
  fetch(service.origin + '/shutdown', {
    method: 'POST', headers: {Authorization: 'Bearer ' + service.hash.slice(1)}
  }).catch(console.error)
})
app.on('window-all-closed', () => app.quit())
// A secondary launch can exit before Electron's ready event.
if (!app.requestSingleInstanceLock()) app.exit(0)
else {
  app.on('second-instance', (_event,args) => {
    handleLaunch(args.includes('--standby') ? 'arm' : args.includes('--hands-free') ? 'listen' : 'show')
  })
  app.whenReady().then(start).catch(fail)
}

