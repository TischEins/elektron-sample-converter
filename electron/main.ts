import { app, BrowserWindow, ipcMain, dialog, protocol, net } from 'electron'
import path from 'path'
import fs from 'fs'
import os from 'os'
import { exec, spawn } from 'child_process'
import { promisify } from 'util'
import { pathToFileURL } from 'url'

const execAsync = promisify(exec)

// Eigenes, gestreamtes Protokoll fürs Audio-Playback (statt Bytes über IPC).
// Muss vor app-ready als privilegiert registriert werden.
protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { secure: true, stream: true, supportFetchAPI: true, bypassCSP: false } }
])

// Datei, die aktuell über media:// ausgeliefert wird (Original oder konvertiertes Temp-WAV)
let currentMediaPath: string | null = null
// Temporär konvertierte Datei, die bei Wechsel/Schließen aufgeräumt wird
let currentTempPath: string | null = null

function mimeForPath(p: string): string {
  const ext = path.extname(p).toLowerCase().slice(1)
  const map: Record<string, string> = {
    wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', oga: 'audio/ogg',
    opus: 'audio/ogg', flac: 'audio/flac', aac: 'audio/aac', m4a: 'audio/mp4',
    mp4: 'audio/mp4', webm: 'audio/webm'
  }
  return map[ext] || 'application/octet-stream'
}

function registerMediaProtocol() {
  protocol.handle('media', async (request) => {
    if (!currentMediaPath) return new Response('No media', { status: 404 })
    // net.fetch übernimmt Range-Requests (Seeking) für file:// automatisch
    const res = await net.fetch(pathToFileURL(currentMediaPath).toString(), {
      headers: request.headers
    })
    const headers = new Headers(res.headers)
    headers.set('Content-Type', mimeForPath(currentMediaPath))
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
  })
}

// Dekodiert die Datei mono auf niedriger Rate und liefert die rohen f32-Samples.
// Per spawn (Stream) statt exec, damit es keine maxBuffer-Grenze bei langen Dateien gibt.
function ffmpegDecodeMono(ffmpegPath: string, filePath: string, sampleRate: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, [
      '-v', 'error',
      '-i', filePath,
      '-ac', '1',
      '-ar', String(sampleRate),
      '-f', 'f32le',
      'pipe:1'
    ])
    const chunks: Buffer[] = []
    let stderr = ''
    proc.stdout.on('data', (d: Buffer) => chunks.push(d))
    proc.stderr.on('data', (d: Buffer) => { stderr += d.toString() })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(chunks))
      else reject(new Error(stderr || `ffmpeg exited with code ${code}`))
    })
  })
}

let mainWindow: BrowserWindow | null = null

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0a0a0c',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0a0a0c',
      symbolColor: '#888',
      height: 36
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    icon: path.join(__dirname, '../public/icon.png')
  })

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173')
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  // DevTools nur auf Tastendruck öffnen (F12 oder Strg/Cmd+Shift+I)
  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.type !== 'keyDown') return
    const toggleDevTools =
      input.key === 'F12' ||
      ((input.control || input.meta) && input.shift && input.key.toLowerCase() === 'i')
    if (toggleDevTools) {
      mainWindow?.webContents.toggleDevTools()
    }
  })
}

app.whenReady().then(() => {
  registerMediaProtocol()
  createWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})

// ── IPC: Open file dialog ──────────────────────────────────────────────────
ipcMain.handle('dialog:openFile', async (
  _event,
  labels: { title: string; audioFiles: string; allFiles: string }
) => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: labels.title,
    filters: [
      {
        name: labels.audioFiles,
        extensions: ['wav', 'mp3', 'flac', 'aif', 'aiff', 'ogg', 'opus',
                      'm4a', 'aac', 'wma', 'mp4', 'webm', 'caf', 'au', 'ra']
      },
      { name: labels.allFiles, extensions: ['*'] }
    ],
    properties: ['openFile']
  })
  return result.canceled ? null : result.filePaths[0]
})

// ── IPC: Save file dialog ──────────────────────────────────────────────────
ipcMain.handle('dialog:saveFile', async (
  _event,
  suggestedName: string,
  labels: { title: string; wavFile: string },
  defaultDir?: string
) => {
  const defaultPath = defaultDir
    ? path.join(defaultDir, suggestedName)
    : suggestedName
  const result = await dialog.showSaveDialog(mainWindow!, {
    title: labels.title,
    defaultPath,
    filters: [{ name: labels.wavFile, extensions: ['wav'] }]
  })
  return result.canceled ? null : result.filePath
})

// ── IPC: Get audio file info ───────────────────────────────────────────────
ipcMain.handle('audio:getInfo', async (_event, filePath: string) => {
  try {
    const ffprobePath = getFfprobePath()
    const { stdout } = await execAsync(
      `"${ffprobePath}" -v quiet -print_format json -show_streams -show_format "${filePath}"`
    )
    const info = JSON.parse(stdout)
    const audioStream = info.streams?.find((s: any) => s.codec_type === 'audio')
    return {
      duration: parseFloat(info.format?.duration || '0'),
      sampleRate: parseInt(audioStream?.sample_rate || '44100'),
      channels: parseInt(audioStream?.channels || '2'),
      bitDepth: audioStream?.bits_per_sample || 16,
      codec: audioStream?.codec_name || 'unknown',
      size: parseInt(info.format?.size || '0')
    }
  } catch (err: any) {
    throw new Error(`FFprobe error: ${err.message}`)
  }
})

// ── IPC: Convert audio ────────────────────────────────────────────────────
ipcMain.handle('audio:convert', async (
  _event,
  filePath: string,
  outputPath: string,
  startTime: number,
  endTime: number,
  gainDb: number
) => {
  try {
    const ffmpegPath = getFfmpegPath()
    const duration = endTime - startTime
    const filters: string[] = ['aformat=channel_layouts=mono']
    if (gainDb !== 0) filters.push(`volume=${gainDb}dB`)
    const afArg = `-af "${filters.join(',')}"`
    const cmd = `"${ffmpegPath}" -y -i "${filePath}" -ss ${startTime} -t ${duration} ${afArg} -ar 48000 -sample_fmt s16 -acodec pcm_s16le "${outputPath}"`
    await execAsync(cmd)
    return { success: true, outputPath }
  } catch (err: any) {
    throw new Error(`Conversion failed: ${err.message}`)
  }
})

// ── IPC: Analyze gain (volumedetect) ──────────────────────────────────────
ipcMain.handle('audio:analyzeGain', async (_event, filePath: string) => {
  try {
    const ffmpegPath = getFfmpegPath()
    // volumedetect schreibt auf stderr
    const { stderr } = await execAsync(
      `"${ffmpegPath}" -i "${filePath}" -af volumedetect -f null NUL`,
      { maxBuffer: 1024 * 1024 }
    )
    const maxMatch = stderr.match(/max_volume:\s*([-\d.]+)\s*dB/)
    const meanMatch = stderr.match(/mean_volume:\s*([-\d.]+)\s*dB/)
    const maxVolume = maxMatch ? parseFloat(maxMatch[1]) : 0
    const meanVolume = meanMatch ? parseFloat(meanMatch[1]) : -18
    // Ziel: -0.1 dBFS (minimaler Headroom)
    const suggestedGain = parseFloat((-0.1 - maxVolume).toFixed(1))
    return { maxVolume, meanVolume, suggestedGain }
  } catch (err: any) {
    throw new Error(`Gain analysis failed: ${err.message}`)
  }
})

// ── IPC: Prepare media for playback (served via media:// protocol) ─────────
async function cleanupTempMedia() {
  if (currentTempPath) {
    try { await fs.promises.unlink(currentTempPath) } catch { /* ignore */ }
    currentTempPath = null
  }
}

ipcMain.handle('audio:prepareMedia', async (_event, filePath: string) => {
  try {
    await cleanupTempMedia()

    // Von Chromium direkt abspielbare Formate werden im Original ausgeliefert,
    // alles andere wird einmalig in ein Temp-WAV konvertiert.
    const ext = path.extname(filePath).toLowerCase().slice(1)
    const playable = ['wav', 'mp3', 'ogg', 'oga', 'opus', 'flac', 'm4a', 'aac', 'mp4', 'webm']

    if (playable.includes(ext)) {
      currentMediaPath = filePath
    } else {
      const tmpPath = path.join(os.tmpdir(), `preview_${Date.now()}.wav`)
      const ffmpegPath = getFfmpegPath()
      await execAsync(`"${ffmpegPath}" -y -i "${filePath}" -ar 48000 -ac 2 "${tmpPath}"`)
      currentTempPath = tmpPath
      currentMediaPath = tmpPath
    }
    // Eindeutige URL pro Datei, damit das Media-Element nicht cacht
    return `media://audio/${Date.now()}`
  } catch (err: any) {
    throw new Error(`Failed to prepare media: ${err.message}`)
  }
})

// Temp-Datei aufräumen, wenn der Renderer die Datei schließt
ipcMain.handle('audio:releaseMedia', async () => {
  currentMediaPath = null
  await cleanupTempMedia()
})

// ── IPC: Pre-compute waveform peaks (avoids full decode in renderer) ───────
ipcMain.handle('audio:getPeaks', async (_event, filePath: string, buckets: number) => {
  try {
    const ffmpegPath = getFfmpegPath()
    // 8 kHz mono ist mehr als genug Auflösung für eine Wellenform-Darstellung
    const raw = await ffmpegDecodeMono(ffmpegPath, filePath, 8000)
    const usableLen = raw.length - (raw.length % 4)
    const samples = new Float32Array(raw.buffer, raw.byteOffset, usableLen / 4)
    const total = samples.length

    const n = Math.max(1, Math.min(buckets, total))
    const peaks = new Array<number>(n).fill(0)
    const bucketSize = total / n

    for (let i = 0; i < n; i++) {
      const start = Math.floor(i * bucketSize)
      const end = Math.min(total, Math.floor((i + 1) * bucketSize))
      let max = 0
      for (let j = start; j < end; j++) {
        const v = Math.abs(samples[j])
        if (v > max) max = v
      }
      peaks[i] = max
    }
    return peaks
  } catch (err: any) {
    throw new Error(`Failed to compute peaks: ${err.message}`)
  }
})

// ── IPC: Delete a selection from a file (non-destructive: creates temp WAV) ─
// Keeps all edit-history temp files so undo/redo can re-serve them.
const editTempFiles = new Set<string>()

ipcMain.handle('audio:deleteSelection', async (
  _event,
  filePath: string,
  startTime: number,
  endTime: number,
  totalDuration: number
) => {
  const ff = getFfmpegPath()
  const tmpPath = path.join(os.tmpdir(), `esc_edit_${Date.now()}.wav`)
  const isAtStart = startTime < 0.01
  const isAtEnd   = endTime > totalDuration - 0.01

  try {
    if (isAtStart && isAtEnd) {
      throw new Error('Cannot delete the entire file')
    } else if (isAtStart) {
      // Keep only [endTime … end]
      await execAsync(
        `"${ff}" -y -i "${filePath}" -ss ${endTime} -c:a pcm_f32le "${tmpPath}"`,
        { maxBuffer: 200 * 1024 * 1024 }
      )
    } else if (isAtEnd) {
      // Keep only [0 … startTime]
      await execAsync(
        `"${ff}" -y -i "${filePath}" -to ${startTime} -c:a pcm_f32le "${tmpPath}"`,
        { maxBuffer: 200 * 1024 * 1024 }
      )
    } else {
      // Delete middle section: concat [0…start] + [end…duration]
      const filter = [
        `[0:a]atrim=end=${startTime},asetpts=PTS-STARTPTS[a]`,
        `[0:a]atrim=start=${endTime},asetpts=PTS-STARTPTS[b]`,
        `[a][b]concat=n=2:v=0:a=1[out]`
      ].join(';')
      await execAsync(
        `"${ff}" -y -i "${filePath}" -filter_complex "${filter}" -map "[out]" -c:a pcm_f32le "${tmpPath}"`,
        { maxBuffer: 200 * 1024 * 1024 }
      )
    }
    editTempFiles.add(tmpPath)
    return tmpPath
  } catch (err: any) {
    try { fs.unlinkSync(tmpPath) } catch { /* ignore */ }
    throw new Error(`Delete failed: ${err.message}`)
  }
})

app.on('will-quit', () => {
  void cleanupTempMedia()
  for (const p of editTempFiles) {
    try { fs.unlinkSync(p) } catch { /* ignore */ }
  }
})

// ── Helpers ───────────────────────────────────────────────────────────────
function getFfmpegPath(): string {
  if (app.isPackaged) {
    const resourcePath = process.resourcesPath
    const bin = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
    return path.join(resourcePath, 'ffmpeg-static', bin)
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('ffmpeg-static') as string
  } catch {
    return 'ffmpeg'
  }
}

function getFfprobePath(): string {
  if (app.isPackaged) {
    const resourcePath = process.resourcesPath
    const bin = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe'
    return path.join(resourcePath, 'ffmpeg-static', bin)
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const ffprobeStatic = require('ffprobe-static') as { path: string }
    return ffprobeStatic.path
  } catch {
    return 'ffprobe'
  }
}
