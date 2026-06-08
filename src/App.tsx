import React, { useState, useCallback } from 'react'
import DropZone from './components/DropZone'
import WaveformEditor from './components/WaveformEditor'
import FileInfo from './components/FileInfo'
import ExportPanel from './components/ExportPanel'
import TitleBar from './components/TitleBar'
import { useI18n } from './i18n'
import './styles/app.css'

export interface AudioFile {
  path: string
  name: string
  mediaUrl: string
  peaks: number[]
  info: {
    duration: number
    sampleRate: number
    channels: number
    bitDepth: number
    codec: string
    size: number
  }
}

const MAX_HISTORY = 10
const PEAKS_BUCKETS = 4000

export default function App() {
  const { t } = useI18n()

  // ── Audio history (undo/redo) ─────────────────────────────────────────────
  const [audioHistory, setAudioHistory] = useState<AudioFile[]>([])
  const [historyIdx, setHistoryIdx]     = useState<number>(-1)

  // Derived current file (null when no file loaded)
  const audioFile = historyIdx >= 0 && historyIdx < audioHistory.length
    ? audioHistory[historyIdx]
    : null

  const canUndo = historyIdx > 0
  const canRedo = historyIdx < audioHistory.length - 1

  // ── Trim / Gain state ─────────────────────────────────────────────────────
  const [trimStart, setTrimStart] = useState(0)
  const [trimEnd, setTrimEnd]     = useState(1)
  const [gainDb, setGainDb]       = useState(0)

  // ── Loading / error state ─────────────────────────────────────────────────
  const [isLoading, setIsLoading]   = useState(false)
  const [isEditing, setIsEditing]   = useState(false)  // during delete operation
  const [error, setError]           = useState<string | null>(null)

  // ── Load file (resets history) ────────────────────────────────────────────
  const loadFile = useCallback(async (filePath: string) => {
    setIsLoading(true)
    setError(null)
    try {
      const [info, mediaUrl, peaks] = await Promise.all([
        window.electronAPI.getAudioInfo(filePath),
        window.electronAPI.prepareMedia(filePath),
        window.electronAPI.getPeaks(filePath, PEAKS_BUCKETS),
      ])
      const name = filePath.split(/[\\/]/).pop() || filePath
      const entry: AudioFile = { path: filePath, name, mediaUrl, peaks, info }
      setAudioHistory([entry])
      setHistoryIdx(0)
      setTrimStart(0)
      setTrimEnd(1)
      setGainDb(0)
    } catch (err: any) {
      setError(err.message || t('loadError'))
    } finally {
      setIsLoading(false)
    }
  }, [t])

  const handleOpenFile = useCallback(async () => {
    const filePath = await window.electronAPI.openFile({
      title: t('dialogOpenTitle'),
      audioFiles: t('dialogAudioFiles'),
      allFiles: t('dialogAllFiles'),
    })
    if (filePath) loadFile(filePath)
  }, [loadFile, t])

  const handleDrop = useCallback((filePath: string) => {
    loadFile(filePath)
  }, [loadFile])

  const handleClear = useCallback(() => {
    window.electronAPI.releaseMedia()
    setAudioHistory([])
    setHistoryIdx(-1)
    setTrimStart(0)
    setTrimEnd(1)
    setError(null)
  }, [])

  // ── Delete selection (creates a new history entry via FFmpeg) ─────────────
  const handleDeleteSelection = useCallback(async (startSec: number, endSec: number) => {
    if (!audioFile) return
    setIsEditing(true)
    setError(null)
    try {
      const newPath = await window.electronAPI.deleteSelection(
        audioFile.path, startSec, endSec, audioFile.info.duration
      )
      const [info, mediaUrl, peaks] = await Promise.all([
        window.electronAPI.getAudioInfo(newPath),
        window.electronAPI.prepareMedia(newPath),
        window.electronAPI.getPeaks(newPath, PEAKS_BUCKETS),
      ])
      const newEntry: AudioFile = { ...audioFile, path: newPath, mediaUrl, info, peaks }
      // Trim any redo-future and keep at most MAX_HISTORY entries
      const newHistory = [...audioHistory.slice(0, historyIdx + 1), newEntry].slice(-MAX_HISTORY)
      setAudioHistory(newHistory)
      setHistoryIdx(newHistory.length - 1)
      setTrimStart(0)
      setTrimEnd(1)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setIsEditing(false)
    }
  }, [audioFile, audioHistory, historyIdx])

  // ── Undo ──────────────────────────────────────────────────────────────────
  const handleUndo = useCallback(async () => {
    if (!canUndo) return
    const prevIdx = historyIdx - 1
    const prev = audioHistory[prevIdx]
    try {
      const mediaUrl = await window.electronAPI.prepareMedia(prev.path)
      setAudioHistory(h => {
        const updated = [...h]
        updated[prevIdx] = { ...prev, mediaUrl }
        return updated
      })
      setHistoryIdx(prevIdx)
      setTrimStart(0)
      setTrimEnd(1)
    } catch (err: any) {
      setError(err.message)
    }
  }, [canUndo, audioHistory, historyIdx])

  // ── Redo ──────────────────────────────────────────────────────────────────
  const handleRedo = useCallback(async () => {
    if (!canRedo) return
    const nextIdx = historyIdx + 1
    const next = audioHistory[nextIdx]
    try {
      const mediaUrl = await window.electronAPI.prepareMedia(next.path)
      setAudioHistory(h => {
        const updated = [...h]
        updated[nextIdx] = { ...next, mediaUrl }
        return updated
      })
      setHistoryIdx(nextIdx)
      setTrimStart(0)
      setTrimEnd(1)
    } catch (err: any) {
      setError(err.message)
    }
  }, [canRedo, audioHistory, historyIdx])

  return (
    <div className="app">
      <TitleBar />
      <div className="app-body">
        {!audioFile ? (
          <div className="empty-state">
            <DropZone onDrop={handleDrop} onOpenFile={handleOpenFile} isLoading={isLoading} />
            {error && <div className="error-banner">{error}</div>}
          </div>
        ) : (
          <div className="editor-layout">
            <div className="editor-top">
              <FileInfo file={audioFile} onClear={handleClear} />
            </div>
            <div className="editor-main" style={{ position: 'relative' }}>
              <WaveformEditor
                audioFile={audioFile}
                trimStart={trimStart}
                trimEnd={trimEnd}
                gainDb={gainDb}
                canUndo={canUndo}
                canRedo={canRedo}
                onTrimChange={(start, end) => { setTrimStart(start); setTrimEnd(end) }}
                onGainChange={setGainDb}
                onDeleteSelection={handleDeleteSelection}
                onUndo={handleUndo}
                onRedo={handleRedo}
              />
              {/* Semi-transparent overlay while FFmpeg is processing a delete */}
              {isEditing && (
                <div className="editor-processing-overlay">
                  <div className="waveform-loading-bar" style={{ width: 200 }} />
                  <span className="editor-processing-text">{t('processing')}</span>
                </div>
              )}
            </div>
            <div className="editor-bottom">
              <ExportPanel
                audioFile={audioFile}
                trimStart={trimStart}
                trimEnd={trimEnd}
                gainDb={gainDb}
              />
            </div>
            {error && <div className="error-banner">{error}</div>}
          </div>
        )}
      </div>
    </div>
  )
}
