import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  openFile: (labels: { title: string; audioFiles: string; allFiles: string }) =>
    ipcRenderer.invoke('dialog:openFile', labels),
  saveFile: (suggestedName: string, labels: { title: string; wavFile: string }, defaultDir?: string) =>
    ipcRenderer.invoke('dialog:saveFile', suggestedName, labels, defaultDir),
  getAudioInfo: (filePath: string) => ipcRenderer.invoke('audio:getInfo', filePath),
  convertAudio: (filePath: string, outputPath: string, startTime: number, endTime: number, gainDb: number) =>
    ipcRenderer.invoke('audio:convert', filePath, outputPath, startTime, endTime, gainDb),
  analyzeGain: (filePath: string) => ipcRenderer.invoke('audio:analyzeGain', filePath),
  prepareMedia: (filePath: string) => ipcRenderer.invoke('audio:prepareMedia', filePath),
  releaseMedia: () => ipcRenderer.invoke('audio:releaseMedia'),
  getPeaks: (filePath: string, buckets: number) => ipcRenderer.invoke('audio:getPeaks', filePath, buckets),
  deleteSelection: (filePath: string, startTime: number, endTime: number, totalDuration: number) =>
    ipcRenderer.invoke('audio:deleteSelection', filePath, startTime, endTime, totalDuration),
})
