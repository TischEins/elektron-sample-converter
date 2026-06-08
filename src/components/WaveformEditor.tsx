import React, { useEffect, useRef, useState, useCallback } from 'react'
import WaveSurfer from 'wavesurfer.js'
import MinimapPlugin from 'wavesurfer.js/dist/plugins/minimap.js'
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.js'
import TimelinePlugin from 'wavesurfer.js/dist/plugins/timeline.js'
import { AudioFile } from '../App'
import { useI18n } from '../i18n'
import './WaveformEditor.css'

// ── Time helpers (module-level, stable) ───────────────────────────────────────

/** Format for the position display: "1:10.32" or "9.80s" */
function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = (sec % 60).toFixed(2)
  return m > 0 ? `${m}:${s.padStart(5, '0')}` : `${Number(s).toFixed(2)}s`
}

/** Format for editable fields: always "M:SS.ss" */
function fmtEdit(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = (sec % 60).toFixed(2)
  return `${m}:${s.padStart(5, '0')}`
}

/** Parse "M:SS.ss" or "SS.ss" → seconds, null on invalid input */
function parseTime(str: string): number | null {
  const s = str.trim()
  const colonMatch = s.match(/^(\d+):(\d{1,2}(?:\.\d*)?)$/)
  if (colonMatch) return parseInt(colonMatch[1], 10) * 60 + parseFloat(colonMatch[2])
  const plainMatch = s.match(/^\d+(?:\.\d*)?$/)
  if (plainMatch) return parseFloat(s)
  return null
}

// ── Editable time input ────────────────────────────────────────────────────────
interface EditableTimeProps {
  valueSec: number
  minSec?: number
  maxSec?: number
  disabled?: boolean
  onChange: (sec: number) => void
}

function EditableTime({ valueSec, minSec = 0, maxSec = Infinity, disabled, onChange }: EditableTimeProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft]     = useState('')

  const commit = () => {
    const parsed = parseTime(draft)
    if (parsed !== null) {
      onChange(Math.max(minSec, Math.min(maxSec, parsed)))
    }
    setEditing(false)
  }

  if (editing) {
    return (
      <input
        className="trim-time-input"
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false) }}
        autoFocus
        spellCheck={false}
      />
    )
  }

  return (
    <span
      className={`value-display trim-time${disabled ? '' : ' trim-time-editable'}`}
      onClick={() => { if (!disabled) { setDraft(fmtEdit(valueSec)); setEditing(true) } }}
      title={disabled ? undefined : 'Click to edit'}
    >
      {fmtEdit(valueSec)}
    </span>
  )
}

interface WaveformEditorProps {
  audioFile: AudioFile
  trimStart: number   // 0..1
  trimEnd: number     // 0..1
  gainDb: number
  canUndo: boolean
  canRedo: boolean
  onTrimChange: (start: number, end: number) => void
  onGainChange: (db: number) => void
  onDeleteSelection: (startSec: number, endSec: number) => void
  onUndo: () => void
  onRedo: () => void
}

const GAIN_MIN = -24
const GAIN_MAX = 24
// Region color: semi-transparent lime tint over the selection
const REGION_COLOR = 'rgba(200, 255, 0, 0.12)'

export default function WaveformEditor({
  audioFile, trimStart, trimEnd, gainDb,
  canUndo, canRedo,
  onTrimChange, onGainChange, onDeleteSelection, onUndo, onRedo,
}: WaveformEditorProps) {
  const { t } = useI18n()

  const containerRef = useRef<HTMLDivElement>(null)
  const minimapRef   = useRef<HTMLDivElement>(null)
  const wsRef        = useRef<WaveSurfer | null>(null)
  const regionsRef   = useRef<InstanceType<typeof RegionsPlugin> | null>(null)
  const regionRef    = useRef<any>(null)           // current WaveSurfer region
  const fitPpsRef    = useRef<number>(1)            // px-per-sec at zoom=1 (fit)

  const [isPlaying, setIsPlaying]   = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration]     = useState(0)
  const [zoomLevel, setZoomLevel]   = useState(1)   // 1 = fit, >1 = zoomed in
  const [isReady, setIsReady]       = useState(false)
  const [isLooping, setIsLooping]   = useState(false)
  const [isAnalyzing, setIsAnalyzing] = useState(false)

  // ── Composite ref — updated synchronously every render, so all callbacks
  //    (WaveSurfer events, keyboard handlers, play/stop) always see fresh values.
  const stateRef = useRef({ isLooping: false, trimStart: 0, trimEnd: 1, duration: 0 })
  stateRef.current = { isLooping, trimStart, trimEnd, duration }

  // ── Init / reinit WaveSurfer when audio file changes ──────────────────────
  useEffect(() => {
    if (!containerRef.current || !minimapRef.current) return

    // Destroy previous instance
    if (wsRef.current) { wsRef.current.destroy(); wsRef.current = null }
    regionsRef.current = null
    regionRef.current  = null
    setIsReady(false); setIsPlaying(false); setCurrentTime(0); setZoomLevel(1)

    // ── Plugins ──
    const minimap = MinimapPlugin.create({
      container: minimapRef.current,
      height: 36,
      waveColor: '#2a2a3a',
      progressColor: '#7acc00',
      overlayColor: 'rgba(200,255,0,0.12)',
    })

    const timeline = TimelinePlugin.create({
      height: 18,
      insertPosition: 'beforebegin',   // renders above the waveform canvas
      primaryColor:     '#4a4a6a',
      secondaryColor:   '#2a2a3a',
      primaryFontColor: '#8c8ca4',
      secondaryFontColor: '#5a5a7a',
      style: { fontSize: '10px', fontFamily: 'IBM Plex Mono, monospace' },
    } as any)

    const regions = RegionsPlugin.create()
    regionsRef.current = regions

    // ── WaveSurfer instance ──
    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: '#3a3a50',
      progressColor: '#c8ff00',
      cursorColor: '#c8ff00',
      cursorWidth: 1,
      height: 'auto',
      normalize: true,
      minPxPerSec: 1,       // allow extreme zoom-out
      fillParent: true,
      interact: true,
      hideScrollbar: false,
      // No barWidth/barGap/barRadius → solid filled waveform like Audacity
      plugins: [minimap, timeline, regions],
    })
    wsRef.current = ws

    // ── Region drag-selection ──
    regions.enableDragSelection({ color: REGION_COLOR })

    regions.on('region-created', (region: any) => {
      // Only one region at a time
      regions.getRegions().forEach((r: any) => { if (r.id !== region.id) r.remove() })
      regionRef.current = region
      const dur = stateRef.current.duration
      if (dur > 0) onTrimChange(region.start / dur, region.end / dur)
    })

    regions.on('region-updated', (region: any) => {
      regionRef.current = region
      const dur = stateRef.current.duration
      if (dur > 0) onTrimChange(region.start / dur, region.end / dur)
    })

    // ── WaveSurfer events ──
    ws.on('ready', () => {
      const dur = ws.getDuration()
      setDuration(dur)
      setIsReady(true)

      // Zoom: fit the entire file into the container width
      const w = containerRef.current?.clientWidth || 800
      const fit = w / Math.max(dur, 0.001)
      fitPpsRef.current = fit
      ws.zoom(fit)

      // Create initial selection region covering the whole file
      // (trimStart/trimEnd from stateRef will be 0 and 1 after reset)
      const { trimStart: ts, trimEnd: te } = stateRef.current
      const r = regions.addRegion({
        start: ts * dur,
        end:   te * dur,
        color: REGION_COLOR,
        drag:  true,
        resize: true,
      })
      regionRef.current = r
    })

    ws.on('error', (err) => console.error('WaveSurfer error:', err))

    ws.on('timeupdate', (t) => {
      setCurrentTime(t)
      const { isLooping, trimStart: ts, trimEnd: te, duration: dur } = stateRef.current
      if (isLooping && dur > 0 && ws.isPlaying()) {
        if (t >= te * dur - 0.1) {
          ws.setTime(ts * dur)
        }
      }
    })

    ws.on('play',   () => setIsPlaying(true))
    ws.on('pause',  () => setIsPlaying(false))
    ws.on('finish', () => {
      const { isLooping, trimStart: ts, duration: dur } = stateRef.current
      setIsPlaying(false)
      if (isLooping && dur > 0) {
        ws.setTime(ts * dur)
        Promise.resolve(ws.play()).catch(() => {})
      }
    })

    ws.load(audioFile.mediaUrl, [audioFile.peaks], audioFile.info.duration)

    return () => {
      ws.destroy()
      wsRef.current  = null
      regionsRef.current = null
      regionRef.current  = null
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioFile.mediaUrl, audioFile.peaks, audioFile.info.duration])

  // ── Sync region position when trim sliders change ─────────────────────────
  useEffect(() => {
    const r = regionRef.current
    if (!r || duration <= 0) return
    const ns = trimStart * duration
    const ne = trimEnd   * duration
    // Avoid circular update: only move if value actually changed
    if (Math.abs(r.start - ns) > 0.001 || Math.abs(r.end - ne) > 0.001) {
      r.setOptions({ start: ns, end: ne })
    }
  }, [trimStart, trimEnd, duration])

  // ── Gain preview via WaveSurfer volume ────────────────────────────────────
  // HTML5 audio volume must be 0..1. For positive gain (>0 dB) the preview
  // stays at full volume — the actual boost is applied by FFmpeg on export.
  useEffect(() => {
    if (!wsRef.current || !isReady) return
    const linear = Math.pow(10, gainDb / 20)
    wsRef.current.setVolume(Math.max(0, Math.min(1, linear)))
  }, [gainDb, isReady])

  // ── Apply zoom ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!wsRef.current || !isReady || fitPpsRef.current <= 0) return
    wsRef.current.zoom(fitPpsRef.current * zoomLevel)
  }, [zoomLevel, isReady])

  // ── Playback ──────────────────────────────────────────────────────────────
  // Read trimStart/duration from stateRef so we always get the latest values,
  // even if the React render that updated trimStart hasn't re-created this
  // callback yet (e.g. right after a region is drawn).
  const handlePlayPause = useCallback(() => {
    if (!wsRef.current || !isReady) return
    if (isPlaying) {
      wsRef.current.pause()
    } else {
      const { trimStart: ts, duration: dur } = stateRef.current
      wsRef.current.setTime(ts * dur)
      Promise.resolve(wsRef.current.play()).catch(() => {})
    }
  }, [isPlaying, isReady])

  const handleStop = useCallback(() => {
    if (!wsRef.current) return
    wsRef.current.pause()
    const { trimStart: ts, duration: dur } = stateRef.current
    wsRef.current.setTime(ts * dur)
  }, [])

  // ── Delete selection ──────────────────────────────────────────────────────
  const handleDeleteClick = useCallback(() => {
    if (!isReady || duration <= 0) return
    const startSec = trimStart * duration
    const endSec   = trimEnd   * duration
    if (endSec - startSec < 0.01) return
    onDeleteSelection(startSec, endSec)
  }, [isReady, duration, trimStart, trimEnd, onDeleteSelection])

  // ── Normalize ─────────────────────────────────────────────────────────────
  const handleNormalize = useCallback(async () => {
    if (!audioFile.path || isAnalyzing) return
    setIsAnalyzing(true)
    try {
      const result = await window.electronAPI.analyzeGain(audioFile.path)
      onGainChange(result.suggestedGain)
    } catch (err) {
      console.error('Normalize failed:', err)
    } finally {
      setIsAnalyzing(false)
    }
  }, [audioFile.path, isAnalyzing, onGainChange])

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault(); handlePlayPause()
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault(); handleDeleteClick()
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault(); onUndo()
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault(); onRedo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handlePlayPause, handleDeleteClick, onUndo, onRedo])

  // ── Zoom buttons ──────────────────────────────────────────────────────────
  const handleZoomIn    = () => setZoomLevel(z => Math.min(z * 1.5, 500))
  const handleZoomOut   = () => setZoomLevel(z => Math.max(z / 1.5, 1))  // can't go below fit
  const handleZoomReset = () => setZoomLevel(1)

  // ── Helpers ───────────────────────────────────────────────────────────────
  const trimStartSec = trimStart * duration
  const trimEndSec   = trimEnd   * duration
  const selectionDur = trimEndSec - trimStartSec
  const gainSign        = gainDb > 0 ? '+' : ''
  const zoomPct         = Math.round(zoomLevel * 100)

  return (
    <div className="waveform-editor">

      {/* ── Main Toolbar ── */}
      <div className="waveform-toolbar">
        <div className="waveform-toolbar-left">
          <button
            className={`btn waveform-btn-play ${isPlaying ? 'playing' : ''}`}
            onClick={handlePlayPause}
            disabled={!isReady}
          >
            {isPlaying ? (
              <svg width="10" height="12" viewBox="0 0 10 12" fill="currentColor">
                <rect x="0" y="0" width="3" height="12" />
                <rect x="7" y="0" width="3" height="12" />
              </svg>
            ) : (
              <svg width="10" height="12" viewBox="0 0 10 12" fill="currentColor">
                <polygon points="0,0 10,6 0,12" />
              </svg>
            )}
            {isPlaying ? t('pause') : t('play')}
          </button>

          <button className="btn" onClick={handleStop} disabled={!isReady}>
            {t('stop')}
          </button>

          <button
            className={`btn waveform-btn-loop ${isLooping ? 'active' : ''}`}
            onClick={() => setIsLooping(l => !l)}
            disabled={!isReady}
            title={t('loop')}
          >
            <svg width="14" height="12" viewBox="0 0 14 12" fill="none"
                 stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="10,0 13,3 10,6" />
              <path d="M2,3 Q2,1 4,1 L13,1" />
              <polyline points="4,12 1,9 4,6" />
              <path d="M12,9 Q12,11 10,11 L1,11" />
            </svg>
            {t('loop')}
          </button>

          <div className="waveform-toolbar-sep" />

          <button
            className="btn btn-danger"
            onClick={handleDeleteClick}
            disabled={!isReady || selectionDur < 0.01}
            title="Delete (Del)"
          >
            {t('deleteSelection')}
          </button>
        </div>

        <div className="waveform-timeinfo">
          <span className="label">{t('position')}</span>
          <span className="value-display">{fmtTime(currentTime)}</span>
          <span className="waveform-time-sep">/</span>
          <span className="value-display">{fmtTime(duration)}</span>
        </div>

        <div className="waveform-toolbar-right">
          <button className="btn btn-xs" onClick={onUndo}  disabled={!canUndo} title="Undo (Ctrl+Z)">
            {t('undo')}
          </button>
          <button className="btn btn-xs" onClick={onRedo}  disabled={!canRedo} title="Redo (Ctrl+Y)">
            {t('redo')}
          </button>
          <div className="waveform-toolbar-sep" />
          <button className="btn" onClick={handleZoomOut}   disabled={!isReady || zoomLevel <= 1} title={t('zoomOut')}>−</button>
          <span className="waveform-zoom-label">{zoomPct}%</span>
          <button className="btn" onClick={handleZoomIn}   disabled={!isReady} title={t('zoomIn')}>+</button>
          <button className="btn" onClick={handleZoomReset} disabled={!isReady}>{t('fit')}</button>
        </div>
      </div>

      {/* ── Gain Toolbar ── */}
      <div className="waveform-gain-bar">
        <span className="label">{t('gain')}</span>
        <button className="btn btn-xs" onClick={handleNormalize} disabled={!isReady || isAnalyzing}>
          {isAnalyzing ? '…' : t('normalize')}
        </button>
        <input
          type="range"
          className="gain-slider"
          min={GAIN_MIN} max={GAIN_MAX} step={0.5}
          value={gainDb}
          onChange={e => onGainChange(Number(e.target.value))}
          disabled={!isReady}
        />
        <span className={`gain-value ${gainDb > 0 ? 'positive' : gainDb < 0 ? 'negative' : ''}`}>
          {gainSign}{gainDb.toFixed(1)} dB
        </span>
        <button className="btn btn-xs" onClick={() => onGainChange(0)} disabled={!isReady || gainDb === 0}>
          {t('gainReset')}
        </button>
      </div>

      {/* ── Waveform canvas ── */}
      <div className="waveform-canvas-wrap">
        {!isReady && (
          <div className="waveform-loading">
            <div className="waveform-loading-bar" />
            <span>{t('analyzing')}</span>
          </div>
        )}
        <div ref={containerRef} className={`waveform-canvas ${isReady ? 'ready' : ''}`} />
      </div>

      {/* ── Minimap (explicit container, outside overflow:hidden wrap) ── */}
      <div ref={minimapRef} className="waveform-minimap" />

      {/* ── Trim sliders (fine adjustment, synced with region) ── */}
      <div className="trim-controls">
        <div className="trim-slider-group">
          <span className="label">{t('start')}</span>
          <input
            type="range" className="trim-slider trim-slider-start"
            min={0} max={1000}
            value={Math.round(trimStart * 1000)}
            onChange={e => {
              const v = Number(e.target.value) / 1000
              if (v < trimEnd - 0.001) onTrimChange(v, trimEnd)
            }}
            disabled={!isReady}
          />
          {/* Editable start time — click to type exact seconds */}
          <EditableTime
            valueSec={trimStartSec}
            minSec={0}
            maxSec={trimEndSec - 0.1}
            disabled={!isReady}
            onChange={sec => duration > 0 && onTrimChange(sec / duration, trimEnd)}
          />
        </div>

        <div className="trim-selection-info">
          <span className="label">{t('selection')}</span>
          <span className="value-display">{fmtTime(selectionDur)}</span>
        </div>

        <div className="trim-slider-group">
          {/* Editable end time — click to type exact seconds */}
          <EditableTime
            valueSec={trimEndSec}
            minSec={trimStartSec + 0.1}
            maxSec={duration}
            disabled={!isReady}
            onChange={sec => duration > 0 && onTrimChange(trimStart, sec / duration)}
          />
          <input
            type="range" className="trim-slider trim-slider-end"
            min={0} max={1000}
            value={Math.round(trimEnd * 1000)}
            onChange={e => {
              const v = Number(e.target.value) / 1000
              if (v > trimStart + 0.001) onTrimChange(trimStart, v)
            }}
            disabled={!isReady}
          />
          <span className="label">{t('end')}</span>
        </div>
      </div>
    </div>
  )
}
