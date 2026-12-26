const {contextBridge, ipcRenderer} = require('electron')
contextBridge.exposeInMainWorld('jarvis', {
  onMinimize: callback => ipcRenderer.on('minimize', () => callback()),
  save: data => ipcRenderer.invoke('report', data)
})
