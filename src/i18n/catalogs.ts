// Prompt 203/207/208 — Versioned trilingual message catalogs with strict {slot} & coverage validation.
import type { LocaleId } from './contract.ts'

export const CATALOG_VERSION = 1

export type MessageKey =
  | 'app.title'
  | 'app.mode.normal'
  | 'app.mode.halo'
  | 'app.controls.mission'
  | 'app.controls.capsule'
  | 'app.controls.notes'
  | 'app.controls.routines'
  | 'app.controls.draft'
  | 'app.controls.games'
  | 'app.controls.studios'
  | 'app.controls.commands'
  | 'app.controls.voice'
  | 'app.controls.voiceOn'
  | 'app.controls.routing'
  | 'app.controls.language'
  | 'app.controls.skipOpening'
  | 'app.controls.muteOpening'
  | 'app.controls.unmuteOpening'
  | 'app.controls.studyScreen'
  | 'app.controls.openLab'
  | 'app.state.standby'
  | 'app.state.listening'
  | 'app.state.thinking'
  | 'app.state.speaking'
  | 'app.state.error'
  | 'app.state.micOff'
  | 'lang.picker.title'
  | 'lang.picker.subtitle'
  | 'lang.picker.uiLabel'
  | 'lang.picker.inputLabel'
  | 'lang.picker.outputLabel'
  | 'lang.picker.dictationLabel'
  | 'lang.picker.skip'
  | 'lang.picker.reset'
  | 'lang.picker.missingPack'
  | 'lang.picker.ready'
  | 'lang.picker.noSilentDownload'
  | 'lang.switched'
  | 'approval.waiting'
  | 'approval.confirm'
  | 'approval.cancel'
  | 'approval.summary'
  | 'approval.expired'
  | 'approval.invalidated'
  | 'tray.show'
  | 'tray.muteAndShow'
  | 'tray.loginToggle'
  | 'tray.quit'
  | 'err.missingModel'
  | 'err.micDenied'
  | 'err.cameraRevoked'
  | 'err.duplicateLaunch'
  | 'err.ttsUnavailable'
  | 'studios.title'
  | 'studios.close'
  | 'studios.tab.lectures'
  | 'studios.tab.research'
  | 'studios.tab.englab'
  | 'studios.tab.logic'
  | 'studios.tab.tools'
  | 'studios.tab.spatial'
  | 'studios.tab.devices'
  | 'studios.tab.semester'
  | 'studios.tab.portfolio'
  | 'studios.tab.proactive'
  | 'studios.tab.showcase'
  | 'mode.explain'
  | 'mode.guide'
  | 'mode.act'
  | 'screen.stopLooking'
  | 'plural.items'

type Catalog = Record<MessageKey, string>

export const CATALOGS: Record<LocaleId, Catalog> = {
  'en-IN': {
    'app.title': 'JARVIS',
    'app.mode.normal': 'Normal mode',
    'app.mode.halo': 'Halo Mode',
    'app.controls.mission': 'Mission',
    'app.controls.capsule': 'Capsule',
    'app.controls.notes': 'Notes',
    'app.controls.routines': 'Routines',
    'app.controls.draft': 'Draft',
    'app.controls.games': 'Games',
    'app.controls.studios': 'Studios',
    'app.controls.commands': 'Commands',
    'app.controls.voice': 'Voice',
    'app.controls.voiceOn': 'Voice · Mic on',
    'app.controls.routing': 'Routing',
    'app.controls.language': 'Language',
    'app.controls.skipOpening': 'Skip opening',
    'app.controls.muteOpening': 'Mute opening',
    'app.controls.unmuteOpening': 'Unmute opening',
    'app.controls.studyScreen': 'Study screen',
    'app.controls.openLab': 'Open lab',
    'app.state.standby': 'Standby',
    'app.state.listening': 'Listening',
    'app.state.thinking': 'Thinking',
    'app.state.speaking': 'Speaking',
    'app.state.error': 'Error',
    'app.state.micOff': 'Microphone off',
    'lang.picker.title': 'Languages & Local Packs',
    'lang.picker.subtitle': 'Choose English, తెలుగు, or தமிழ் independently for interface, input, speech, and dictation.',
    'lang.picker.uiLabel': 'Interface',
    'lang.picker.inputLabel': 'Incoming speech',
    'lang.picker.outputLabel': 'Assistant reply',
    'lang.picker.dictationLabel': 'Dictation',
    'lang.picker.skip': 'Skip for now',
    'lang.picker.reset': 'Reset to English',
    'lang.picker.missingPack': 'Pack missing ({size}) — explicit install required.',
    'lang.picker.ready': 'Ready locally',
    'lang.picker.noSilentDownload': 'No language pack is ever downloaded silently.',
    'lang.switched': 'Switched {surface} language to {language}.',
    'approval.waiting': 'Waiting for your confirmation',
    'approval.confirm': 'Confirm',
    'approval.cancel': 'Cancel',
    'approval.summary': '{agent} wants to {action} on {target}: {payload}',
    'approval.expired': 'Approval expired. Nothing was executed.',
    'approval.invalidated': 'Action changed. Please review the updated request.',
    'tray.show': 'Show JARVIS',
    'tray.muteAndShow': 'Mute and show',
    'tray.loginToggle': 'Start listening at Windows sign-in',
    'tray.quit': 'Quit JARVIS',
    'err.missingModel': 'Local model {model} is missing. Run Setup to install it.',
    'err.micDenied': 'Microphone access was denied. Enable it in Windows Privacy Settings.',
    'err.cameraRevoked': 'Camera access failed or was revoked. Retry when no other app holds it.',
    'err.duplicateLaunch': 'JARVIS is already running. Bringing the existing window forward.',
    'err.ttsUnavailable': 'Native {language} voice pack is not installed yet. Text reply is shown locally.',
    'studios.title': 'JARVIS Studios',
    'studios.close': 'Close',
    'studios.tab.lectures': 'Lectures',
    'studios.tab.research': 'Research',
    'studios.tab.englab': 'Eng Lab',
    'studios.tab.logic': 'Logic',
    'studios.tab.tools': 'Tools',
    'studios.tab.spatial': 'Spatial',
    'studios.tab.devices': 'Devices',
    'studios.tab.semester': 'Semester',
    'studios.tab.portfolio': 'Portfolio',
    'studios.tab.proactive': 'Automation',
    'studios.tab.showcase': 'Showcase',
    'mode.explain': 'Explain mode',
    'mode.guide': 'Guide mode',
    'mode.act': 'Act mode',
    'screen.stopLooking': 'Stop looking at my screen',
    'plural.items': '{count} item|{count} items',
  },
  'te-IN': {
    'app.title': 'JARVIS',
    'app.mode.normal': 'సాధారణ మోడ్',
    'app.mode.halo': 'హేలో మోడ్',
    'app.controls.mission': 'మిషన్',
    'app.controls.capsule': 'క్యాప్సూల్',
    'app.controls.notes': 'నోట్స్',
    'app.controls.routines': 'రూటీన్స్',
    'app.controls.draft': 'డ్రాఫ్ట్',
    'app.controls.games': 'గేమ్స్',
    'app.controls.studios': 'స్టూడియోలు',
    'app.controls.commands': 'కమాండ్లు',
    'app.controls.voice': 'వాయిస్',
    'app.controls.voiceOn': 'వాయిస్ · మైక్ ఆన్',
    'app.controls.routing': 'రౌటింగ్',
    'app.controls.language': 'భాష',
    'app.controls.skipOpening': 'ప్రారంభాన్ని దాటవేయి',
    'app.controls.muteOpening': 'సౌండ్ మ్యూట్ చేయి',
    'app.controls.unmuteOpening': 'సౌండ్ ఆన్ చేయి',
    'app.controls.studyScreen': 'స్క్రీన్ చదువు',
    'app.controls.openLab': 'ల్యాబ్ తెరువు',
    'app.state.standby': 'స్టాండ్‌బై',
    'app.state.listening': 'వింటున్నాను',
    'app.state.thinking': 'ఆలోచిస్తున్నాను',
    'app.state.speaking': 'మాట్లాడుతున్నాను',
    'app.state.error': 'లోపం',
    'app.state.micOff': 'మైక్రోఫోన్ ఆఫ్',
    'lang.picker.title': 'భాషలు & లోకల్ ప్యాక్‌లు',
    'lang.picker.subtitle': 'ఇంటర్‌ఫేస్, ఇన్‌పుట్, వాయిస్ మరియు డిక్టేషన్ కోసం English, తెలుగు లేదా தமிழ் ఎంచుకోండి.',
    'lang.picker.uiLabel': 'ఇంటర్‌ఫేస్',
    'lang.picker.inputLabel': 'మాట్లాడే భాష',
    'lang.picker.outputLabel': 'సమాధాన భాష',
    'lang.picker.dictationLabel': 'డిక్టేషన్',
    'lang.picker.skip': 'ఇప్పుడు దాటవేయి',
    'lang.picker.reset': 'English కు రీసెట్',
    'lang.picker.missingPack': 'ప్యాక్ లేదు ({size}) — స్పష్టమైన ఇన్‌స్టాల్ అవసరం.',
    'lang.picker.ready': 'లోకల్‌గా సిద్ధంగా ఉంది',
    'lang.picker.noSilentDownload': 'ఏ భాషా ప్యాక్‌ను మీ అనుమతి లేకుండా డౌన్‌లోడ్ చేయదు.',
    'lang.switched': '{surface} భాష {language} కు మార్చబడింది.',
    'approval.waiting': 'మీ నిర్ధారణ కోసం వేచి ఉన్నాను',
    'approval.confirm': 'నిర్ధారించు',
    'approval.cancel': 'రద్దు చేయి',
    'approval.summary': '{agent} {target} పై {action} చేయాలనుకుంటోంది: {payload}',
    'approval.expired': 'అనుమతి గడువు ముగిసింది. ఏమీ చేయబడలేదు.',
    'approval.invalidated': 'చర్య మారింది. దయచేసి కొత్త అభ్యర్థనను పరిశీలించండి.',
    'tray.show': 'JARVIS చూపించు',
    'tray.muteAndShow': 'మ్యూట్ చేసి చూపించు',
    'tray.loginToggle': 'Windows సైన్-ఇన్ వద్ద వినడం ప్రారంభించు',
    'tray.quit': 'JARVIS మూసివేయి',
    'err.missingModel': 'లోకల్ మోడల్ {model} లేదు. Setup ద్వారా ఇన్‌స్టాల్ చేయండి.',
    'err.micDenied': 'మైక్రోఫోన్ అనుమతి నిరాకరించబడింది. Windows సెట్టింగ్స్‌లో ఆన్ చేయండి.',
    'err.cameraRevoked': 'కెమెరా తెరవలేకపోయాను. వేరే యాప్ వాడట్లేదని సరిచూడండి.',
    'err.duplicateLaunch': 'JARVIS ఇప్పటికే రన్ అవుతోంది. ఆ విండోను ముందుకు తెస్తున్నాను.',
    'err.ttsUnavailable': 'లోకల్ {language} వాయిస్ ప్యాక్ ఇంకా ఇన్‌స్టాల్ కాలేదు. టెక్స్ట్ సమాధానం ఇక్కడే ఉంది.',
    'studios.title': 'JARVIS స్టూడియోలు',
    'studios.close': 'మూసివేయి',
    'studios.tab.lectures': 'లెక్చర్లు',
    'studios.tab.research': 'పరిశోధన',
    'studios.tab.englab': 'ఇంజినీరింగ్ ల్యాబ్',
    'studios.tab.logic': 'లాజిక్',
    'studios.tab.tools': 'టూల్స్',
    'studios.tab.spatial': 'స్పేషియల్',
    'studios.tab.devices': 'పరికరాలు',
    'studios.tab.semester': 'సెమిస్టర్',
    'studios.tab.portfolio': 'పోర్ట్‌ఫోలియో',
    'studios.tab.proactive': 'ఆటోమేషన్',
    'studios.tab.showcase': 'షోకేస్',
    'mode.explain': 'వివరణ మోడ్',
    'mode.guide': 'గైడ్ మోడ్',
    'mode.act': 'చర్య మోడ్',
    'screen.stopLooking': 'నా స్క్రీన్ చూడటం ఆపు',
    'plural.items': '{count} అంశం|{count} అంశాలు',
  },
  'ta-IN': {
    'app.title': 'JARVIS',
    'app.mode.normal': 'இயல்பு முறை',
    'app.mode.halo': 'ஹேலோ முறை',
    'app.controls.mission': 'மிஷன்',
    'app.controls.capsule': 'கேப்சூல்',
    'app.controls.notes': 'குறிப்புகள்',
    'app.controls.routines': 'வழக்கங்கள்',
    'app.controls.draft': 'வரைவு',
    'app.controls.games': 'விளையாட்டுகள்',
    'app.controls.studios': 'ஸ்டுடியோக்கள்',
    'app.controls.commands': 'கட்டளைகள்',
    'app.controls.voice': 'குரல்',
    'app.controls.voiceOn': 'குரல் · மைக் ஆன்',
    'app.controls.routing': 'ரூட்டிங்',
    'app.controls.language': 'மொழி',
    'app.controls.skipOpening': 'தொடக்கத்தைத் தவிர்த்து விடு',
    'app.controls.muteOpening': 'ஒலியை முடக்கு',
    'app.controls.unmuteOpening': 'ஒலியை இயக்கு',
    'app.controls.studyScreen': 'திரையைப் படி',
    'app.controls.openLab': 'ஆய்வகம் திற',
    'app.state.standby': 'காத்திருப்பு',
    'app.state.listening': 'கேட்கிறேன்',
    'app.state.thinking': 'சிந்திக்கிறேன்',
    'app.state.speaking': 'பேசுகிறேன்',
    'app.state.error': 'பிழை',
    'app.state.micOff': 'மைக்ரோஃபோன் ஆஃப்',
    'lang.picker.title': 'மொழிகள் & உள்ளூர் தொகுப்புகள்',
    'lang.picker.subtitle': 'இடைமுகம், பேச்சு, பதில் மற்றும் டிக்டேஷனுக்கு English, తెలుగు அல்லது தமிழ் தேர்வு செய்யவும்.',
    'lang.picker.uiLabel': 'இடைமுகம்',
    'lang.picker.inputLabel': 'கேட்கும் மொழி',
    'lang.picker.outputLabel': 'பதில் மொழி',
    'lang.picker.dictationLabel': 'டிக்டேஷன்',
    'lang.picker.skip': 'இப்போது தவிர்க்கவும்',
    'lang.picker.reset': 'English-க்கு மீட்டமை',
    'lang.picker.missingPack': 'தொகுப்பு இல்லை ({size}) — வெளிப்படையான நிறுவல் தேவை.',
    'lang.picker.ready': 'உள்ளூரில் தயார்',
    'lang.picker.noSilentDownload': 'எந்த மொழித் தொகுப்பும் உங்கள் அனுமதியின்றி பதிவிறக்கப்படாது.',
    'lang.switched': '{surface} மொழி {language} ஆக மாற்றப்பட்டது.',
    'approval.waiting': 'உங்கள் உறுதிப்படுத்தலுக்காகக் காத்திருக்கிறேன்',
    'approval.confirm': 'உறுதிப்படுத்து',
    'approval.cancel': 'ரத்து செய்',
    'approval.summary': '{agent} {target}-இல் {action} செய்ய விரும்புகிறது: {payload}',
    'approval.expired': 'அனுமதி காலாவதியானது. எதுவும் செய்யப்படவில்லை.',
    'approval.invalidated': 'செயல் மாற்றப்பட்டது. புதுப்பிக்கப்பட்ட கோரிக்கையை மதிப்பாய்வு செய்க.',
    'tray.show': 'JARVIS காட்டு',
    'tray.muteAndShow': 'ஒலி முடக்கிக் காட்டு',
    'tray.loginToggle': 'Windows உள்நுழைவில் கேட்கத் தொடங்கு',
    'tray.quit': 'JARVIS வெளியேறு',
    'err.missingModel': 'உள்ளூர் மாடல் {model} இல்லை. Setup மூலம் நிறுவவும்.',
    'err.micDenied': 'மைக்ரோஃபோன் அனுமதி மறுக்கப்பட்டது. Windows அமைப்புகளில் இயக்கவும்.',
    'err.cameraRevoked': 'கேமரா அணுகல் தோல்வியடைந்தது. வேறு செயலி பயன்படுத்தவில்லை என்பதைச் சரிபார்க்கவும்.',
    'err.duplicateLaunch': 'JARVIS ஏற்கனவே இயங்குகிறது. அந்தச் சாளரத்தை முன் கொண்டுவருகிறேன்.',
    'err.ttsUnavailable': 'உள்ளூர் {language} குரல் தொகுப்பு இன்னும் நிறுவப்படவில்லை. உரைப் பதில் இங்கே உள்ளது.',
    'studios.title': 'JARVIS ஸ்டுடியோக்கள்',
    'studios.close': 'மூடு',
    'studios.tab.lectures': 'விரிவுரைகள்',
    'studios.tab.research': 'ஆராய்ச்சி',
    'studios.tab.englab': 'பொறியியல் ஆய்வகம்',
    'studios.tab.logic': 'தர்க்கம்',
    'studios.tab.tools': 'கருவிகள்',
    'studios.tab.spatial': 'வெளியியல்',
    'studios.tab.devices': 'சாதனங்கள்',
    'studios.tab.semester': 'பருவம்',
    'studios.tab.portfolio': 'போர்ட்ஃபோலியோ',
    'studios.tab.proactive': 'தானியக்கம்',
    'studios.tab.showcase': 'காட்சி',
    'mode.explain': 'விளக்க முறை',
    'mode.guide': 'வழிகாட்டி முறை',
    'mode.act': 'செயல் முறை',
    'screen.stopLooking': 'என் திரையைப் பார்ப்பதை நிறுத்து',
    'plural.items': '{count} உருப்படி|{count} உருப்படிகள்',
  },
}

function extractSlots(template: string): string[] {
  return [...new Set([...template.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map(m => m[1]))].sort()
}

export function validateCatalogs(catalogs: Record<LocaleId, Record<string, string>> = CATALOGS): {
  ok: boolean
  missing: Array<{ locale: LocaleId; key: string }>
  slotMismatches: Array<{ locale: LocaleId; key: string; expected: string[]; actual: string[] }>
  coverage: Record<LocaleId, { present: number; total: number; pct: number }>
} {
  const base = catalogs['en-IN']
  const baseKeys = Object.keys(base)
  const missing: Array<{ locale: LocaleId; key: string }> = []
  const slotMismatches: Array<{ locale: LocaleId; key: string; expected: string[]; actual: string[] }> = []
  const coverage = {} as Record<LocaleId, { present: number; total: number; pct: number }>

  for (const locale of ['en-IN', 'te-IN', 'ta-IN'] as LocaleId[]) {
    const cat = catalogs[locale] ?? {}
    let present = 0
    for (const key of baseKeys) {
      const val = cat[key]
      if (typeof val !== 'string' || !val.trim()) {
        missing.push({ locale, key })
        continue
      }
      present++
      const expected = extractSlots(base[key])
      const actual = extractSlots(val)
      if (expected.join(',') !== actual.join(',')) {
        slotMismatches.push({ locale, key, expected, actual })
      }
    }
    coverage[locale] = {
      present,
      total: baseKeys.length,
      pct: baseKeys.length ? Number(((present / baseKeys.length) * 100).toFixed(1)) : 100,
    }
  }
  return { ok: missing.length === 0 && slotMismatches.length === 0, missing, slotMismatches, coverage }
}

export function t(locale: LocaleId, key: MessageKey, slots?: Record<string, string | number>): string {
  const tpl = CATALOGS[locale]?.[key] ?? CATALOGS['en-IN'][key] ?? key
  if (!slots) return tpl
  return tpl.replace(/\{([a-zA-Z0-9_]+)\}/g, (_m, k) => (k in slots ? String(slots[k]) : `{${k}}`))
}

export function tPlural(locale: LocaleId, key: MessageKey, count: number): string {
  const tpl = CATALOGS[locale]?.[key] ?? CATALOGS['en-IN'][key]
  const [sing, plur] = tpl.split('|')
  const chosen = count === 1 ? sing : (plur ?? sing)
  return chosen.replace(/\{count\}/g, String(count))
}
