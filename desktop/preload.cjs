const {contextBridge, ipcRenderer} = require('electron')
contextBridge.exposeInMainWorld('jarvis', {
  onMinimize: callback => ipcRenderer.on('minimize', () => callback()),
  setCompact: value => ipcRenderer.invoke('compact', value),
  setFullscreen: value => ipcRenderer.invoke('fullscreen', value),
  getReducedMotion: () => ipcRenderer.invoke('read-reduced-motion'),
  openStudyFile: () => ipcRenderer.invoke('study-file'),
  setReducedMotion: value => ipcRenderer.invoke('write-reduced-motion', value),
  onVoiceShortcut: callback => {
    const listener = () => callback()
    ipcRenderer.on('voice-shortcut', listener)
    return () => ipcRenderer.removeListener('voice-shortcut', listener)
  },
  save: data => ipcRenderer.invoke('report', data)
})
