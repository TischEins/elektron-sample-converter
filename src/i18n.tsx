import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'

export type Lang = 'en' | 'de'

export const LANGS: { code: Lang; label: string }[] = [
  { code: 'en', label: 'EN' },
  { code: 'de', label: 'DE' },
]

const en = {
  // DropZone
  dropLoading: 'Loading file…',
  dropUnsupportedTitle: 'Unsupported format',
  dropUnsupportedSub: 'Please use an audio file',
  dropReleaseTitle: 'Release to load',
  dropTitle: 'Drag an audio file here',
  dropOr: 'or',
  openFile: 'Open file',
  // FileInfo
  infoCodec: 'Codec',
  infoDuration: 'Duration',
  infoSampleRate: 'Sample Rate',
  infoChannels: 'Channels',
  infoBit: 'Bit',
  infoExportFormat: 'Export Format',
  close: '✕ Close',
  // WaveformEditor
  play: 'PLAY',
  pause: 'PAUSE',
  stop: '■ STOP',
  loop: 'LOOP',
  position: 'Position',
  zoomOut: 'Zoom Out',
  zoomIn: 'Zoom In',
  fit: 'FIT',
  analyzing: 'Analyzing waveform…',
  start: 'START',
  end: 'END',
  selection: 'Selection',
  gain: 'Gain',
  normalize: 'NORMALIZE',
  gainReset: 'RESET',
  // ExportPanel
  sampleName: 'Sample name',
  targetFolder: 'Target folder',
  noFolder: 'Choose on first export',
  length: 'Length',
  saved: 'Saved:',
  exportFailed: 'Export failed',
  converting: 'CONVERTING…',
  export: '↓ EXPORT',
  quickExport: '↓ QUICK EXPORT',
  deleteSelection: 'DEL',
  undo: 'UNDO',
  redo: 'REDO',
  processing: 'Processing…',
  // App
  loadError: 'Failed to load file',
  // Native dialogs (main process)
  dialogOpenTitle: 'Open audio file',
  dialogAudioFiles: 'Audio Files',
  dialogAllFiles: 'All Files',
  dialogSaveTitle: 'Save sample',
  dialogWavFile: 'WAV File',
}

export type TKey = keyof typeof en

const de: Record<TKey, string> = {
  dropLoading: 'Lade Datei…',
  dropUnsupportedTitle: 'Format nicht unterstützt',
  dropUnsupportedSub: 'Bitte eine Audio-Datei verwenden',
  dropReleaseTitle: 'Loslassen zum Laden',
  dropTitle: 'Audio-Datei hierher ziehen',
  dropOr: 'oder',
  openFile: 'Datei öffnen',
  infoCodec: 'Codec',
  infoDuration: 'Dauer',
  infoSampleRate: 'Sample Rate',
  infoChannels: 'Kanäle',
  infoBit: 'Bit',
  infoExportFormat: 'Export-Format',
  close: '✕ Schließen',
  play: 'PLAY',
  pause: 'PAUSE',
  stop: '■ STOP',
  loop: 'LOOP',
  position: 'Position',
  zoomOut: 'Verkleinern',
  zoomIn: 'Vergrößern',
  fit: 'FIT',
  analyzing: 'Analysiere Wellenform…',
  start: 'START',
  end: 'ENDE',
  selection: 'Auswahl',
  gain: 'Lautstärke',
  normalize: 'NORMALISIEREN',
  gainReset: 'RESET',
  sampleName: 'Sample-Name',
  targetFolder: 'Zielordner',
  noFolder: 'Beim ersten Export wählen',
  length: 'Länge',
  saved: 'Gespeichert:',
  exportFailed: 'Export fehlgeschlagen',
  converting: 'KONVERTIERE…',
  export: '↓ EXPORTIEREN',
  quickExport: '↓ DIREKT EXPORTIEREN',
  deleteSelection: 'LÖSCHEN',
  undo: 'ZURÜCK',
  redo: 'WIEDER',
  processing: 'Verarbeite…',
  loadError: 'Fehler beim Laden der Datei',
  dialogOpenTitle: 'Audio-Datei öffnen',
  dialogAudioFiles: 'Audio-Dateien',
  dialogAllFiles: 'Alle Dateien',
  dialogSaveTitle: 'Sample speichern',
  dialogWavFile: 'WAV-Datei',
}

const translations: Record<Lang, Record<TKey, string>> = { en, de }

const STORAGE_KEY = 'esc.lang'

function detectInitialLang(): Lang {
  const stored = (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY)) as Lang | null
  if (stored === 'en' || stored === 'de') return stored
  return 'en' // App läuft standardmäßig auf Englisch
}

interface I18nContextValue {
  lang: Lang
  setLang: (lang: Lang) => void
  t: (key: TKey) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectInitialLang)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* localStorage nicht verfügbar – ignorieren */
    }
  }, [])

  const t = useCallback((key: TKey) => translations[lang][key] ?? translations.en[key] ?? key, [lang])

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  )
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used within an I18nProvider')
  return ctx
}
