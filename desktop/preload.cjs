const {contextBridge, ipcRenderer} = require('electron')
contextBridge.exposeInMainWorld('jarvis', {
  standby: process.argv.includes('--jarvis-listener'),
  quit: () => ipcRenderer.invoke('quit-assistant'),
  deskReady: () => ipcRenderer.send('desk-ready'),
  setVisible: visible => ipcRenderer.invoke('desk-visibility',visible),
  onDeskState: callback => {
    const listener = (_,state) => callback(state)
    ipcRenderer.on('desk-state',listener)
    return () => ipcRenderer.removeListener('desk-state',listener)
  },
  onMinimize: callback => ipcRenderer.on('minimize', () => callback()),
  setCompact: value => ipcRenderer.invoke('compact', value),
  setFullscreen: value => ipcRenderer.invoke('fullscreen', value),
  getReducedMotion: () => ipcRenderer.invoke('read-reduced-motion'),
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
