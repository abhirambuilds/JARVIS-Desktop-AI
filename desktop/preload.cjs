const {contextBridge, ipcRenderer} = require('electron')
contextBridge.exposeInMainWorld('jarvis', {
  standby: process.argv.includes('--jarvis-listener'),
  quit: () => ipcRenderer.invoke('quit-assistant'),
  gestureStore:{
    getItem:()=>ipcRenderer.sendSync('gesture-profile','read'),
    setItem:(_key,data)=>{if(!ipcRenderer.sendSync('gesture-profile','save',data))throw Error('Could not store profile')},
    removeItem:()=>{if(!ipcRenderer.sendSync('gesture-profile','delete'))throw Error('Could not clear profile')}
  },
  memoryStore:{
    getItem:()=>ipcRenderer.sendSync('memory-store','read'),
    setItem:(data)=>{if(!ipcRenderer.sendSync('memory-store','save',data))throw Error('Could not save memory')},
    removeItem:()=>{if(!ipcRenderer.sendSync('memory-store','delete'))throw Error('Could not clear memory')}
  },
  screenCapture:opts=>ipcRenderer.invoke('study-capture',opts),
  savePhoto:dataUrl=>ipcRenderer.invoke('save-photo',dataUrl),
  readCrop:data=>ipcRenderer.invoke('study-ocr',data),
  onStudy:callback=>{
    const listener=(_,selection)=>callback(selection)
    ipcRenderer.on('study-selection',listener)
    return ()=>ipcRenderer.removeListener('study-selection',listener)
  },
  deskReady: () => ipcRenderer.send('desk-ready'),
  setVisible: visible => ipcRenderer.invoke('desk-visibility',visible),
  onDeskState: callback => {
    const listener = (_,state) => callback(state)
    ipcRenderer.on('desk-state',listener)
    return () => ipcRenderer.removeListener('desk-state',listener)
  },
  onMinimize: callback => ipcRenderer.on('minimize', () => callback()),
  setGestureOverlay: on=>ipcRenderer.invoke('gesture-overlay',on),
  setCapsuleOverlay: (on,expanded)=>ipcRenderer.invoke('capsule-overlay',on,Boolean(expanded)),
  getPrivacy: ()=>ipcRenderer.invoke('privacy-get'),
  setPrivacy: state=>ipcRenderer.invoke('privacy-set',state),
  pickDocument: ()=>ipcRenderer.invoke('doc-pick'),
  pickOfficeFile: ()=>ipcRenderer.invoke('office-pick-preview'),
  saveDrawing: data=>ipcRenderer.invoke('save-drawing',data),
  setStudyOverlay: on => ipcRenderer.invoke('study-overlay', on),
  setCompact: value => ipcRenderer.invoke('compact', value),
  setFullscreen: value => ipcRenderer.invoke('fullscreen', value),
  getReducedMotion: () => ipcRenderer.invoke('read-reduced-motion'),
  routineOpen: (id,input) => ipcRenderer.invoke("routine-open",id,input),
  handoff: task => ipcRenderer.invoke('task-handoff', task),
  openStudyFile: () => ipcRenderer.invoke('study-file'),
  setReducedMotion: value => ipcRenderer.invoke('write-reduced-motion', value),
  onVoiceShortcut: callback => {
    const listener = () => callback()
    ipcRenderer.on('voice-shortcut', listener)
    return () => ipcRenderer.removeListener('voice-shortcut', listener)
  },
  save: data => ipcRenderer.invoke('report', data)
})
