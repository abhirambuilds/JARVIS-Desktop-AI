// App Privacy Blacklist for Electron screen capture (Open Skydive parity).
// Stored locally in userData/privacy-blacklist.json. Zero telemetry.
const fs = require('node:fs')
const path = require('node:path')

const DEFAULT_BLOCKED_KEYWORDS = [
  '1password', 'bitwarden', 'keepass', 'lastpass', 'dashlane', 'nordpass',
  'keychain', 'incognito', 'inprivate', 'private browsing', 'banking',
  'online bank', 'paypal', 'upi', 'credential manager', 'windows security',
  'wallet', 'metamask', 'seed phrase', 'authenticator',
]

function configFile(userData) {
  return path.join(userData, 'privacy-blacklist.json')
}

function loadBlacklist(userData) {
  try {
    const raw = JSON.parse(fs.readFileSync(configFile(userData), 'utf8'))
    return {
      enabled: raw?.enabled !== false,
      customKeywords: Array.isArray(raw?.customKeywords)
        ? raw.customKeywords.map(s => String(s).trim().toLowerCase().slice(0,64)).filter(Boolean).slice(0, 64)
        : [],
    }
  } catch {
    return {enabled: true, customKeywords: []}
  }
}

function saveBlacklist(userData, state) {
  const clean = {
    enabled: state?.enabled !== false,
    customKeywords: Array.isArray(state?.customKeywords)
      ? [...new Set(state.customKeywords.map(s => String(s).trim().toLowerCase().slice(0,64)).filter(Boolean))].slice(0, 64)
      : [],
  }
  const file = configFile(userData)
  fs.mkdirSync(path.dirname(file), {recursive: true})
  const tmp = file + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 2), 'utf8')
  fs.renameSync(tmp, file)
  return clean
}

function matchBlockedTitle(title, state) {
  if (!state?.enabled || !title) return null
  const lower = String(title).toLowerCase()
  const rules = [...DEFAULT_BLOCKED_KEYWORDS, ...(state.customKeywords || [])]
  return rules.find(kw => kw && lower.includes(kw)) || null
}

module.exports = {
  DEFAULT_BLOCKED_KEYWORDS,
  loadBlacklist,
  saveBlacklist,
  matchBlockedTitle,
  configFile,
}
