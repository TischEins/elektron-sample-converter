import React, { useState, useRef, useCallback } from 'react'
import { useI18n } from '../i18n'
import './DropZone.css'

interface DropZoneProps {
  onDrop: (filePath: string) => void
  onOpenFile: () => void
  isLoading: boolean
}

const SUPPORTED = ['wav','mp3','flac','aif','aiff','ogg','opus','m4a','aac','wma','mp4','webm','caf','au']

export default function DropZone({ onDrop, onOpenFile, isLoading }: DropZoneProps) {
  const { t } = useI18n()
  const [isDragging, setIsDragging] = useState(false)
  const [dragError, setDragError] = useState(false)
  const dragCounter = useRef(0)

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current++
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDragging(true)
      setDragError(false)
    }
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current--
    if (dragCounter.current === 0) {
      setIsDragging(false)
      setDragError(false)
    }
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    dragCounter.current = 0

    const files = Array.from(e.dataTransfer.files)
    if (files.length === 0) return

    const file = files[0]
    const ext = file.name.split('.').pop()?.toLowerCase() || ''

    if (!SUPPORTED.includes(ext)) {
      setDragError(true)
      setTimeout(() => setDragError(false), 2000)
      return
    }

    // In Electron, File object has a 'path' property
    const filePath = (file as any).path
    if (filePath) onDrop(filePath)
  }, [onDrop])

  return (
    <div
      className={`dropzone ${isDragging ? 'dragging' : ''} ${dragError ? 'error' : ''} ${isLoading ? 'loading' : ''}`}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <div className="dropzone-inner">
        {isLoading ? (
          <>
            <div className="dropzone-spinner" />
            <p className="dropzone-title">{t('dropLoading')}</p>
          </>
        ) : dragError ? (
          <>
            <div className="dropzone-icon error-icon">✕</div>
            <p className="dropzone-title">{t('dropUnsupportedTitle')}</p>
            <p className="dropzone-sub">{t('dropUnsupportedSub')}</p>
          </>
        ) : isDragging ? (
          <>
            <div className="dropzone-icon drop-icon">↓</div>
            <p className="dropzone-title">{t('dropReleaseTitle')}</p>
          </>
        ) : (
          <>
            <div className="dropzone-waveform-icon">
              {[3,5,8,12,9,14,10,7,11,8,13,6,9,4,7,10,8,5,3,6].map((h, i) => (
                <div key={i} className="dropzone-bar" style={{ height: `${h * 3}px` }} />
              ))}
            </div>
            <p className="dropzone-title">{t('dropTitle')}</p>
            <p className="dropzone-sub">{t('dropOr')}</p>
            <button className="btn btn-primary" onClick={onOpenFile}>
              <span>{t('openFile')}</span>
            </button>
            <p className="dropzone-formats">
              {SUPPORTED.map(f => f.toUpperCase()).join(' · ')}
            </p>
          </>
        )}
      </div>
    </div>
  )
}
