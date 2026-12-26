const {contextBridge, ipcRenderer} = require('electron')
contextBridge.exposeInMainWorld('jarvis', {
  onMinimize: callback => ipcRenderer.on('minimize', () => callback()),
  setCompact: value => ipcRenderer.invoke('compact', value),
  setFullscreen: value => ipcRenderer.invoke('fullscreen', value),
  save: data => ipcRenderer.invoke('report', data)
})
