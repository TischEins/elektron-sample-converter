import React from 'react'
import { useI18n, LANGS } from '../i18n'
import './TitleBar.css'

export default function TitleBar() {
  const { lang, setLang } = useI18n()

  return (
    <div className="titlebar">
      <div className="titlebar-logo">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <rect x="1" y="5" width="2" height="6" fill="var(--accent)" />
          <rect x="4" y="3" width="2" height="10" fill="var(--accent)" />
          <rect x="7" y="1" width="2" height="14" fill="var(--accent)" />
          <rect x="10" y="4" width="2" height="8" fill="var(--accent)" opacity="0.7" />
          <rect x="13" y="6" width="2" height="4" fill="var(--accent)" opacity="0.4" />
        </svg>
      </div>
      <span className="titlebar-title">ELEKTRON SAMPLE CONVERTER</span>
      <div className="titlebar-right">
        <div className="titlebar-lang">
          {LANGS.map(({ code, label }) => (
            <button
              key={code}
              className={`titlebar-lang-btn ${lang === code ? 'active' : ''}`}
              onClick={() => setLang(code)}
              aria-pressed={lang === code}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="titlebar-target">→ MODEL:SAMPLES</span>
      </div>
    </div>
  )
}
