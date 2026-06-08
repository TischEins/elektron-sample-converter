interface AudioInfo {
  duration: number
  sampleRate: number
  channels: number
  bitDepth: number
  codec: string
  size: number
}

interface OpenDialogLabels {
  title: string
  audioFiles: string
  allFiles: string
}

interface SaveDialogLabels {
  title: string
  wavFile: string
}

interface ElectronAPI {
  openFile: (labels: OpenDialogLabels) => Promise<string | null>
  saveFile: (suggestedName: string, labels: SaveDialogLabels, defaultDir?: string) => Promise<string | null>
  getAudioInfo: (filePath: string) => Promise<AudioInfo>
  convertAudio: (
    filePath: string,
    outputPath: string,
    startTime: number,
    endTime: number,
    gainDb: number
  ) => Promise<{ success: boolean; outputPath: string }>
  analyzeGain: (filePath: string) => Promise<{ maxVolume: number; meanVolume: number; suggestedGain: number }>
  prepareMedia: (filePath: string) => Promise<string>
  releaseMedia: () => Promise<void>
  getPeaks: (filePath: string, buckets: number) => Promise<number[]>
  deleteSelection: (filePath: string, startTime: number, endTime: number, totalDuration: number) => Promise<string>
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}

export {}
