const TOKEN_LOCAL_KEY = '_ch_token'
const TOKEN_SYNC_KEY = '_ch_token_sync'

let currentToken = null
let currentSource = null
let revealToken = false

const t = (key, substitutions) => {
  try {
    return chrome.i18n.getMessage(key, substitutions) || key
  } catch {
    return key
  }
}

const tokenValueEl = document.getElementById('tokenValue')
const tokenSourceEl = document.getElementById('tokenSource')
const tokenLengthEl = document.getElementById('tokenLength')
const lastReadAtEl = document.getElementById('lastReadAt')
const statusMessageEl = document.getElementById('statusMessage')
const toggleTokenBtn = document.getElementById('toggleToken')
const copyTokenBtn = document.getElementById('copyToken')
const refreshTokenBtn = document.getElementById('refreshToken')

const normalizeToken = (value) =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const maskToken = (token) => {
  if (!token) return t('optionsTokenNotFound')
  if (token.length <= 12) return token.replace(/.(?=.{4})/g, '•')
  return `${token.slice(0, 8)}${'•'.repeat(Math.max(8, token.length - 12))}${token.slice(-4)}`
}

const setStatus = (message, type = '') => {
  statusMessageEl.textContent = message || ''
  statusMessageEl.className = `status${type ? ` ${type}` : ''}`
}

const readStorageValue = (areaName, key) =>
  new Promise((resolve) => {
    try {
      chrome.storage[areaName].get([key], (result) => {
        resolve(normalizeToken(result?.[key]))
      })
    } catch {
      resolve(null)
    }
  })

const readBestToken = async () => {
  const syncToken = await readStorageValue('sync', TOKEN_SYNC_KEY)
  if (syncToken) return { token: syncToken, source: 'sync' }
  const localToken = await readStorageValue('local', TOKEN_LOCAL_KEY)
  if (localToken) return { token: localToken, source: 'local' }
  return { token: null, source: null }
}

const formatSource = (source) => {
  if (source === 'sync') return t('optionsSourceSync')
  if (source === 'local') return t('optionsSourceLocal')
  return t('optionsSourceUnavailable')
}

const applyI18n = () => {
  document.title = t('optionsDocumentTitle')
  document.documentElement.lang = (chrome.i18n.getUILanguage?.() || 'en').replace('_', '-')
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n')
    if (!key) return
    node.textContent = t(key)
  })
  tokenValueEl.textContent = t('optionsLoadingToken')
}

const render = () => {
  tokenSourceEl.textContent = formatSource(currentSource)
  tokenLengthEl.textContent = currentToken ? t('optionsLengthChars', String(currentToken.length)) : '-'
  tokenValueEl.textContent = currentToken
    ? (revealToken ? currentToken : maskToken(currentToken))
    : t('optionsTokenNotFound')
  toggleTokenBtn.textContent = revealToken ? t('optionsToggleHide') : t('optionsToggleShow')
  toggleTokenBtn.disabled = !currentToken
  copyTokenBtn.disabled = !currentToken
}

const markReadTime = () => {
  const locale = chrome.i18n.getUILanguage?.() || navigator.language || undefined
  lastReadAtEl.textContent = new Date().toLocaleString(locale)
}

const loadToken = async ({ silent = false } = {}) => {
  setStatus(silent ? '' : t('optionsStatusRefreshing'))
  const result = await readBestToken()
  currentToken = result.token
  currentSource = result.source
  revealToken = false
  render()
  markReadTime()
  if (!currentToken) {
    setStatus(t('optionsStatusNoTokenFound'), 'error')
    return
  }
  if (!silent) setStatus(t('optionsStatusTokenLoaded'), 'success')
}

const fallbackCopy = async (text) => {
  const textArea = document.createElement('textarea')
  textArea.value = text
  textArea.setAttribute('readonly', 'readonly')
  textArea.style.position = 'fixed'
  textArea.style.opacity = '0'
  document.body.appendChild(textArea)
  textArea.select()
  document.execCommand('copy')
  document.body.removeChild(textArea)
}

const copyToken = async () => {
  if (!currentToken) {
    setStatus(t('optionsStatusCopyUnavailable'), 'error')
    return
  }
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(currentToken)
    else await fallbackCopy(currentToken)
    setStatus(t('optionsStatusTokenCopied'), 'success')
  } catch {
    try {
      await fallbackCopy(currentToken)
      setStatus(t('optionsStatusTokenCopied'), 'success')
    } catch {
      setStatus(t('optionsStatusCopyFailed'), 'error')
    }
  }
}

toggleTokenBtn.addEventListener('click', () => {
  if (!currentToken) return
  revealToken = !revealToken
  render()
})

copyTokenBtn.addEventListener('click', () => {
  copyToken().catch(() => {
    setStatus(t('optionsStatusCopyFailed'), 'error')
  })
})

refreshTokenBtn.addEventListener('click', () => {
  loadToken().catch(() => {
    setStatus(t('optionsStatusRefreshFailed'), 'error')
  })
})

if (chrome?.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    const syncChanged = areaName === 'sync' && Object.prototype.hasOwnProperty.call(changes, TOKEN_SYNC_KEY)
    const localChanged = areaName === 'local' && Object.prototype.hasOwnProperty.call(changes, TOKEN_LOCAL_KEY)
    if (!syncChanged && !localChanged) return
    loadToken({ silent: true }).catch(() => {})
  })
}

applyI18n()

loadToken().catch(() => {
  setStatus(t('optionsStatusLoadFailed'), 'error')
  tokenSourceEl.textContent = t('statusError')
  tokenLengthEl.textContent = '-'
  tokenValueEl.textContent = t('optionsStatusTokenReadFailed')
  toggleTokenBtn.disabled = true
  copyTokenBtn.disabled = true
})
