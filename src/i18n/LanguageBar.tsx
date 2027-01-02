// Prompt 201/202/210 — Trilingual language switcher & first-run preview (zero silent downloads).
import {useEffect, useState} from 'react'
import {X} from 'lucide-react'
import {
  DEFAULT_CAPABILITY_MATRIX,
  LOCALE_META,
  type CapabilityEntry,
  type LanguagePreferences,
  type LocaleId,
} from './contract'
import {t} from './catalogs'
import './language-bar.css'

export function LanguageModal({
  prefs,
  capabilities: supplied,
  onChange,
  onReset,
  onClose,
}: {
  prefs: LanguagePreferences
  capabilities?: Record<LocaleId, CapabilityEntry>
  onChange: (next: LanguagePreferences) => void
  onReset: () => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const [detected,setDetected]=useState<Record<LocaleId,CapabilityEntry>>()
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    if(supplied)return
    const ctl=new AbortController()
    const timer=window.setTimeout(()=>ctl.abort(),14000)
    let active=true
    fetch('/voice/languages',{method:'POST',headers:{Authorization:'Bearer '+location.hash.slice(1)}, signal:ctl.signal,cache:'no-store'})
      .then(async response=>{
        if(!response.ok)throw Error('probe')
        const {locales}=await response.json()
        const next=structuredClone(DEFAULT_CAPABILITY_MATRIX)
        for(const id of Object.keys(next) as LocaleId[]){
          for(const field of ['asr','tts','ocr'] as const){
            const status=locales?.[id]?.[field]
            if(status!=='ready' && status!=='missing-pack')throw Error('probe')
            next[id][field].status=status
          }
        }
        if(active)setDetected(next)
      }).catch(()=>{if(active)setFailed(true)}).finally(()=>clearTimeout(timer))
    return ()=>{active=false;clearTimeout(timer);ctl.abort()}
  },[supplied])
  const capabilities=supplied ?? detected
  const loc = prefs.uiLocale
  const inputId=prefs.inputLocale==='auto' ? prefs.uiLocale : prefs.inputLocale
  const activeInput=capabilities?.[inputId].asr
  const activeOutput=capabilities?.[prefs.outputLocale].tts
  const activeOcr=capabilities?.[loc].ocr

  return <div className="lang-mask" onClick={onClose}>
    <section className="lang-card" role="dialog" aria-label={t(loc, 'lang.picker.title')} onClick={e => e.stopPropagation()}>
      <div className="lang-head">
        <h2>{t(loc, 'lang.picker.title')}</h2>
        <button aria-label={t(loc, 'studios.close')} onClick={onClose}><X size={15}/> {t(loc, 'studios.close')}</button>
      </div>
      <p className="lang-sub">{t(loc, 'lang.picker.subtitle')}</p>

      <div className="lang-preview-cards" role="group" aria-label="Language preview">
        {(['en-IN', 'te-IN', 'ta-IN'] as LocaleId[]).map(id => {
          const meta = LOCALE_META[id]
          const cap = capabilities?.[id]
          const allReady = cap && cap.asr.status === 'ready' && cap.tts.status === 'ready' && cap.ocr.status === 'ready'
          return <button key={id} aria-pressed={prefs.uiLocale === id} onClick={() => onChange({...prefs, uiLocale: id})}>
            <strong>{meta.nativeName}</strong>
            <span>{meta.sampleLine}</span>
            <small className={allReady ? '' : 'warn'}>
              {!cap ? (failed?'Check unavailable':'Checking…') : allReady ? t(loc, 'lang.picker.ready') : t(loc,'lang.picker.missingPack',{size:[cap.asr.status!=='ready'?'ASR':'',cap.tts.status!=='ready'?'TTS':'',cap.ocr.status!=='ready'?'OCR':''].filter(Boolean).join(' + ')})}
            </small>
          </button>
        })}
      </div>

      <div className="lang-grid">
        <label>{t(loc, 'lang.picker.uiLabel')}
          <select aria-label={t(loc, 'lang.picker.uiLabel')} value={prefs.uiLocale} onChange={e => onChange({...prefs, uiLocale: e.target.value as LocaleId})}>
            <option value="en-IN">English (India)</option>
            <option value="te-IN">తెలుగు</option>
            <option value="ta-IN">தமிழ்</option>
          </select>
        </label>
        <label>{t(loc, 'lang.picker.inputLabel')}
          <select aria-label={t(loc, 'lang.picker.inputLabel')} value={prefs.inputLocale} onChange={e => onChange({...prefs, inputLocale: e.target.value as LocaleId | 'auto'})}>
            <option value="auto">Auto (en / te / ta)</option>
            <option value="en-IN">English (India)</option>
            <option value="te-IN">తెలుగు</option>
            <option value="ta-IN">தமிழ்</option>
          </select>
        </label>
        <label>{t(loc, 'lang.picker.outputLabel')}
          <select aria-label={t(loc, 'lang.picker.outputLabel')} value={prefs.outputLocale} onChange={e => onChange({...prefs, outputLocale: e.target.value as LocaleId})}>
            <option value="en-IN">English (India)</option>
            <option value="te-IN">తెలుగు</option>
            <option value="ta-IN">தமிழ்</option>
          </select>
        </label>
        <label>{t(loc, 'lang.picker.dictationLabel')}
          <select aria-label={t(loc, 'lang.picker.dictationLabel')} value={prefs.dictationLocale} onChange={e => onChange({...prefs, dictationLocale: e.target.value as LocaleId | 'auto'})}>
            <option value="auto">Auto (en / te / ta)</option>
            <option value="en-IN">English (India)</option>
            <option value="te-IN">తెలుగు</option>
            <option value="ta-IN">தமிழ்</option>
          </select>
        </label>
      </div>

      <div className="lang-sample-box" role="status" data-probe-state={capabilities?'checked':failed?'failed':'waiting'}>
        {activeInput && activeOutput && activeOcr ? <>
          <div>ASR · {inputId} · {activeInput.status}</div>
          <div>TTS · {prefs.outputLocale} · {activeOutput.status}</div>
          <div>OCR · {loc} · {activeOcr.status}</div>
          <div>Local inventory only. Desktop speech currently runs in English.</div>
        </> : failed?'Could not check installed packs.':'Checking local language packs…'}
      </div>

      <p className="lang-note">{t(loc, 'lang.picker.noSilentDownload')}</p>
      <div className="lang-foot">
        <button onClick={onReset}>{t(loc, 'lang.picker.reset')}</button>
        <button onClick={onClose}>{t(loc, 'lang.picker.skip')}</button>
      </div>
    </section>
  </div>
}
