import React from 'react'
import { AudioFile } from '../App'
import { useI18n } from '../i18n'
import './FileInfo.css'

interface FileInfoProps {
  file: AudioFile
  onClear: () => void
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = (seconds % 60).toFixed(3)
  return m > 0 ? `${m}:${s.padStart(6, '0')}` : `${s}s`
}

function formatSize(bytes: number): string {
  if (bytes > 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / 1024).toFixed(0)} KB`
}

export default function FileInfo({ file, onClear }: FileInfoProps) {
  const { t } = useI18n()
  const { info } = file
  const channelLabel = info.channels === 1 ? 'MONO' : info.channels === 2 ? 'STEREO' : `${info.channels}CH`

  return (
    <div className="fileinfo">
      <div className="fileinfo-name">
        <span className="fileinfo-filename">{file.name}</span>
        <span className="fileinfo-size">{formatSize(info.size)}</span>
      </div>
      <div className="fileinfo-meta">
        <div className="fileinfo-stat">
          <span className="label">{t('infoCodec')}</span>
          <span className="value-display">{info.codec.toUpperCase()}</span>
        </div>
        <div className="fileinfo-divider" />
        <div className="fileinfo-stat">
          <span className="label">{t('infoDuration')}</span>
          <span className="value-display">{formatDuration(info.duration)}</span>
        </div>
        <div className="fileinfo-divider" />
        <div className="fileinfo-stat">
          <span className="label">{t('infoSampleRate')}</span>
          <span className="value-display">{(info.sampleRate / 1000).toFixed(1)} kHz</span>
        </div>
        <div className="fileinfo-divider" />
        <div className="fileinfo-stat">
          <span className="label">{t('infoChannels')}</span>
          <span className="value-display">{channelLabel}</span>
        </div>
        {info.bitDepth > 0 && (
          <>
            <div className="fileinfo-divider" />
            <div className="fileinfo-stat">
              <span className="label">{t('infoBit')}</span>
              <span className="value-display">{info.bitDepth}</span>
            </div>
          </>
        )}
        <div className="fileinfo-spacer" />
        <div className="fileinfo-target">
          <span className="label">{t('infoExportFormat')}</span>
          <span className="fileinfo-target-value">16 bit · 48 kHz · MONO</span>
        </div>
        <button className="btn" onClick={onClear}>{t('close')}</button>
      </div>
    </div>
  )
}
