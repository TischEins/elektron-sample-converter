import React, { useState, useEffect, useCallback } from 'react'
import { AudioFile } from '../App'
import { useI18n } from '../i18n'
import './ExportPanel.css'

interface ExportPanelProps {
  audioFile: AudioFile
  trimStart: number
  trimEnd: number
  gainDb: number
}

type ExportState = 'idle' | 'converting' | 'done' | 'error'

// Entfernt unter Windows ungültige Dateinamen-Zeichen
function sanitizeName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '').trim()
}

export default function ExportPanel({ audioFile, trimStart, trimEnd, gainDb }: ExportPanelProps) {
  const { t } = useI18n()
  const [state, setState] = useState<ExportState>('idle')
  const [outputPath, setOutputPath] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [sampleName, setSampleName] = useState('')
  const [targetFolder, setTargetFolder] = useState<string | null>(() =>
    localStorage.getItem('esc.targetFolder')
  )

  const { duration } = audioFile.info
  const startTime = trimStart * duration
  const endTime = trimEnd * duration
  const selectionDuration = endTime - startTime

  // Namensfeld bei neuer Datei mit dem Original-Namen (ohne Endung) vorbelegen
  useEffect(() => {
    setSampleName(audioFile.name.replace(/\.[^.]+$/, ''))
    setState('idle')
    setOutputPath(null)
    setErrorMsg(null)
  }, [audioFile.path, audioFile.name])

  const cleanName = sanitizeName(sampleName)

  function saveFolder(fullPath: string) {
    const dir = fullPath.replace(/[\\/][^\\/]+$/, '')
    setTargetFolder(dir)
    localStorage.setItem('esc.targetFolder', dir)
  }

  const doConvert = useCallback(async (savePath: string) => {
    const result = await window.electronAPI.convertAudio(
      audioFile.path, savePath, startTime, endTime, gainDb
    )
    saveFolder(result.outputPath)
    setOutputPath(result.outputPath)
    setState('done')
  }, [audioFile.path, startTime, endTime, gainDb])

  async function handleExport() {
    if (!cleanName) return
    setState('converting')
    setErrorMsg(null)
    setOutputPath(null)
    try {
      const savePath = await window.electronAPI.saveFile(
        `${cleanName}.wav`,
        { title: t('dialogSaveTitle'), wavFile: t('dialogWavFile') },
        targetFolder ?? undefined
      )
      if (!savePath) { setState('idle'); return }
      await doConvert(savePath)
    } catch (err: any) {
      setErrorMsg(err.message || t('exportFailed'))
      setState('error')
    }
  }

  async function handleQuickExport() {
    if (!cleanName || !targetFolder) return
    setState('converting')
    setErrorMsg(null)
    setOutputPath(null)
    try {
      // Datei direkt im gemerkten Ordner speichern — kein Dialog
      const sep = targetFolder.includes('/') ? '/' : '\\'
      const savePath = `${targetFolder}${sep}${cleanName}.wav`
      await doConvert(savePath)
    } catch (err: any) {
      setErrorMsg(err.message || t('exportFailed'))
      setState('error')
    }
  }

  function formatTime(t: number) {
    const m = Math.floor(t / 60)
    const s = (t % 60).toFixed(2)
    return m > 0 ? `${m}:${s.padStart(5, '0')}` : `${Number(s).toFixed(2)}s`
  }

  return (
    <div className="export-panel">
      <div className="export-summary">
        <div className="export-stat">
          <span className="label">{t('selection')}</span>
          <span className="value-display">{formatTime(startTime)} – {formatTime(endTime)}</span>
        </div>
        <div className="export-stat-divider" />
        <div className="export-stat">
          <span className="label">{t('length')}</span>
          <span className="value-display">{formatTime(selectionDuration)}</span>
        </div>
        <div className="export-stat-divider" />
        <div className="export-name">
          <span className="label">{t('sampleName')}</span>
          <div className="export-name-field">
            <input
              type="text"
              className="export-name-input"
              value={sampleName}
              onChange={(e) => setSampleName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleExport() }}
              spellCheck={false}
            />
            <span className="export-name-ext">.wav</span>
          </div>
        </div>
        <div className="export-stat-divider" />
        <div className="export-spec">
          <div className="export-spec-tag">PCM</div>
          <div className="export-spec-tag">16 BIT</div>
          <div className="export-spec-tag">48 kHz</div>
          <div className="export-spec-tag">MONO</div>
        </div>
        <div className="export-spacer" />

        <div className="export-folder">
          <span className="label">{t('targetFolder')}</span>
          <span
            className={`export-folder-path ${targetFolder ? '' : 'empty'}`}
            title={targetFolder ?? ''}
          >
            {targetFolder
              ? targetFolder.split(/[\\/]/).pop()
              : t('noFolder')}
          </span>
        </div>

        {state === 'done' && (
          <div className="export-success">
            <span className="export-success-icon">✓</span>
            <span className="export-success-text">{t('saved')}</span>
            <span className="export-path" title={outputPath || ''}>
              {outputPath?.split(/[\\/]/).pop()}
            </span>
          </div>
        )}

        {state === 'error' && (
          <div className="export-error">{errorMsg}</div>
        )}

        <div className="export-buttons">
          {targetFolder && (
            <button
              className={`btn btn-primary export-btn ${state === 'converting' ? 'loading' : ''}`}
              onClick={handleQuickExport}
              disabled={state === 'converting' || selectionDuration < 0.01 || !cleanName}
              title={targetFolder}
            >
              {state === 'converting' ? (
                <><span className="export-spinner" />{t('converting')}</>
              ) : (
                <>{t('quickExport')}</>
              )}
            </button>
          )}
          <button
            className={`btn ${targetFolder ? '' : 'btn-primary'} export-btn ${state === 'converting' ? 'loading' : ''}`}
            onClick={handleExport}
            disabled={state === 'converting' || selectionDuration < 0.01 || !cleanName}
          >
            {state === 'converting' && !targetFolder ? (
              <><span className="export-spinner" />{t('converting')}</>
            ) : (
              <>{t('export')}</>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
