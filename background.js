// Backend produção
const BACKEND_URL = 'https://backendsagrado.onrender.com/chess'
const REVIEW_URL =
  'https://chromewebstore.google.com/detail/stockfish-helper-chess/bgccabokfgdkckmagifoeekfcdnmhlbm?authuser=0&hl=pt-BR'
const TOKEN_LOCAL_KEY = '_ch_token'
const TOKEN_SYNC_KEY = '_ch_token_sync'
const PREMIUM_MAX_DEPTH = 12
const FREE_MAX_DEPTH = 5
const PREMIUM_MAX_MULTIPV = 8
const FREE_MAX_MULTIPV = 1
const STYLE_MODE_VALUES = new Set([
  'default',
  'aggressive',
  'defensive',
  'endgame',
  'suicide',
  'human',
])

const json = async (res) => {
  try {
    return await res.json()
  } catch {
    return null
  }
}

const UCI_MOVE_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/

const sanitizeUciMoves = (value, max = 600) => {
  const out = []
  if (Array.isArray(value)) {
    for (const item of value) {
      const move = typeof item === 'string' ? item.trim().toLowerCase() : ''
      if (!UCI_MOVE_RE.test(move)) continue
      out.push(move)
      if (out.length >= max) break
    }
    return out
  }
  if (typeof value === 'string') {
    const tokens = value.split(/[\s,]+/).filter(Boolean)
    for (const token of tokens) {
      const move = token.trim().toLowerCase()
      if (!UCI_MOVE_RE.test(move)) continue
      out.push(move)
      if (out.length >= max) break
    }
  }
  return out
}

const normalizeToken = (value) =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const normalizeCountryCode = (value) => {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : ''
  return /^[A-Z]{2}$/.test(code) ? code : null
}

const countryFromLanguage = (value) => {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return null
  const tags = raw.split(',')
  for (const tagRaw of tags) {
    const tag = (tagRaw.split(';')[0] || '').trim()
    if (!tag) continue
    const parts = tag.split('-')
    if (parts.length >= 2) {
      const region = normalizeCountryCode(parts[parts.length - 1])
      if (region) return region
    }
    if (tag.toLowerCase() === 'pt') return 'BR'
  }
  return null
}

const getAcceptLanguage = (msg) => {
  const fromMsg = typeof msg?.acceptLanguage === 'string' && msg.acceptLanguage.trim()
    ? msg.acceptLanguage.trim()
    : null
  if (fromMsg) return fromMsg

  if (Array.isArray(navigator.languages) && navigator.languages.length) {
    const list = navigator.languages
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
    if (list.length) return list.join(',')
  }

  const fromNavigator = typeof navigator.language === 'string' ? navigator.language.trim() : ''
  return fromNavigator || null
}

const getCheckoutCountry = (msg) => {
  const fromMsg = normalizeCountryCode(msg?.country)
  if (fromMsg) return fromMsg
  return countryFromLanguage(getAcceptLanguage(msg))
}

const readLocalToken = () =>
  new Promise((resolve) => {
    try {
      chrome.storage.local.get([TOKEN_LOCAL_KEY], (r) =>
        resolve(normalizeToken(r?.[TOKEN_LOCAL_KEY]))
      )
    } catch {
      resolve(null)
    }
  })

const readSyncToken = () =>
  new Promise((resolve) => {
    try {
      chrome.storage.sync.get([TOKEN_SYNC_KEY], (r) =>
        resolve(normalizeToken(r?.[TOKEN_SYNC_KEY]))
      )
    } catch {
      resolve(null)
    }
  })

const readCachedStatus = () =>
  new Promise((resolve) => {
    try {
      chrome.storage.local.get(['_ch_status'], (r) => resolve(r?._ch_status || null))
    } catch {
      resolve(null)
    }
  })

const hasPremiumAccess = (status) =>
  status?.isActive === true && status?.isPaid === true

const isUsageLimitReached = ({ premium = false, requestsToday = null, dailyLimit = null, requestsRemaining = null }) => {
  if (premium) return false
  const remainingReached = Number.isFinite(requestsRemaining) && requestsRemaining <= 0
  const usageReached =
    Number.isFinite(requestsToday) &&
    Number.isFinite(dailyLimit) &&
    dailyLimit >= 0 &&
    requestsToday >= dailyLimit
  return remainingReached || usageReached
}

const clampDepthForPlan = (value, premium) => {
  const minDepth = 1
  const maxDepth = premium ? PREMIUM_MAX_DEPTH : FREE_MAX_DEPTH
  return Number.isFinite(value)
    ? Math.min(maxDepth, Math.max(minDepth, Math.floor(value)))
    : premium
      ? 6
      : 5
}

const clampMultipvForPlan = (value, premium) => {
  const maxMultipv = premium ? PREMIUM_MAX_MULTIPV : FREE_MAX_MULTIPV
  return Number.isFinite(value) ? Math.min(maxMultipv, Math.max(1, Math.floor(value))) : 1
}

const normalizeStyleMode = (value, fallback = 'default') => {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return STYLE_MODE_VALUES.has(normalized) ? normalized : fallback
}

const clampStyleModeForPlan = (value, premium) => {
  const normalized = normalizeStyleMode(value, 'default')
  return premium ? normalized : 'default'
}

const toFiniteOrNull = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

const pickFirstFinite = (...values) => {
  for (const value of values) {
    const parsed = toFiniteOrNull(value)
    if (parsed !== null) return Math.max(0, Math.floor(parsed))
  }
  return null
}

const normalizeLanguageTag = (value) => {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (!raw) return null
  const base = raw.split(',')[0].split(';')[0].split('-')[0].trim()
  return /^[a-z]{2,3}$/.test(base) ? base : null
}

const normalizeFeatureCounterKey = (value) => {
  const key = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  return key ? key.slice(0, 64) : null
}

const sanitizeFeatureCounters = (raw) => {
  if (!raw || typeof raw !== 'object') return {}
  const out = {}
  for (const [key, value] of Object.entries(raw)) {
    const safeKey = normalizeFeatureCounterKey(key)
    if (!safeKey) continue
    const n = Number.parseInt(String(value), 10)
    if (!Number.isFinite(n) || n <= 0) continue
    out[safeKey] = Math.min(100000, n)
  }
  return out
}

const sanitizeFeatureState = (raw) => {
  if (!raw || typeof raw !== 'object') return {}
  const out = {}
  const toInt = (v, min, max) => {
    const n = Number.parseInt(String(v), 10)
    if (!Number.isFinite(n)) return null
    return Math.min(max, Math.max(min, n))
  }
  const toBool = (v) => v === true || v === '1' || v === 1

  const depth = toInt(raw.movesAheadDepth, 1, PREMIUM_MAX_DEPTH)
  if (depth != null) out.movesAheadDepth = depth
  const startAtMove = toInt(raw.startAtMove, 1, 200)
  if (startAtMove != null) out.startAtMove = startAtMove
  const multiPv = toInt(raw.multiPv, 1, PREMIUM_MAX_MULTIPV)
  if (multiPv != null) out.multiPv = multiPv
  if (raw.styleMode != null) out.styleMode = normalizeStyleMode(raw.styleMode, 'default')
  const autoDelayMin = toInt(raw.autoDelayMin, 0, 30)
  if (autoDelayMin != null) out.autoDelayMin = autoDelayMin
  const autoDelayMax = toInt(raw.autoDelayMax, 0, 30)
  if (autoDelayMax != null) out.autoDelayMax = autoDelayMax

  if (raw.botRatingRange != null) out.botRatingRange = String(raw.botRatingRange).slice(0, 40)
  if (raw.language != null) {
    const lang = normalizeLanguageTag(raw.language)
    if (lang) out.language = lang
  }
  if (raw.showEnemyBestMove != null) out.showEnemyBestMove = toBool(raw.showEnemyBestMove)
  if (raw.showArrows != null) out.showArrows = toBool(raw.showArrows)
  if (raw.hideSuggestions != null) out.hideSuggestions = toBool(raw.hideSuggestions)
  if (raw.autoPlay != null) out.autoPlay = toBool(raw.autoPlay)
  if (raw.wizardChess != null) out.wizardChess = toBool(raw.wizardChess)
  if (raw.analyzePlayerMoves != null) out.analyzePlayerMoves = toBool(raw.analyzePlayerMoves)

  return out
}

const buildCachedStatus = (data) => ({
  isActive: data?.isActive,
  isPaid: data?.isPaid,
  trialRemaining: data?.trialRemaining,
  expiresAt: data?.expiresAt,
  requestsToday: pickFirstFinite(
    data?.requestsToday,
    data?.suggestionsToday,
    data?.requestsUsedToday,
    data?.usageToday
  ),
  dailyLimit: pickFirstFinite(
    data?.dailyLimit,
    data?.requestsDailyLimit,
    data?.suggestionsDailyLimit
  ),
  requestsRemaining: pickFirstFinite(
    data?.requestsRemaining,
    data?.suggestionsRemaining,
    data?.dailyRemaining
  ),
  ts: Date.now(),
})

const saveTokenEverywhere = async (token) => {
  const t = normalizeToken(token)
  if (!t) return null
  try { await chrome.storage.local.set({ [TOKEN_LOCAL_KEY]: t }) } catch {}
  try { await chrome.storage.sync.set({ [TOKEN_SYNC_KEY]: t }) } catch {}
  return t
}

const getToken = async (hintToken = null) => {
  const hinted = normalizeToken(hintToken)
  if (hinted) {
    await saveTokenEverywhere(hinted)
    return hinted
  }

  const syncToken = await readSyncToken()
  if (syncToken) {
    await saveTokenEverywhere(syncToken)
    return syncToken
  }

  const localToken = await readLocalToken()
  if (localToken) {
    await saveTokenEverywhere(localToken)
    return localToken
  }

  return null
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return

  if (msg.type === '__fen_stockfish_open_review__') {
    try {
      chrome.tabs.create({ url: REVIEW_URL })
      sendResponse({ ok: true })
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e))
      sendResponse({ ok: false, error: err.message || String(err) })
    }
    return
  }

  // --- Register user ---
  if (msg.type === '__fen_stockfish_register__') {
    ;(async () => {
      try {
        const token = await getToken(msg?.extensionToken)
        if (!token) {
          sendResponse({ ok: false, error: 'no_token' })
          return
        }
        const headers = { 'content-type': 'application/json', 'x-chess-token': token }

        const res = await fetch(`${BACKEND_URL}/register`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            platform: msg.platform || null,
            platformUserId: msg.platformUserId || null,
            username: msg.username || null,
            country: msg.country || null,
            rating: msg.rating || null,
            extensionToken: token,
          }),
        })

        const data = await json(res)
        if (!res.ok) {
          sendResponse({ ok: false, error: data?.error || `HTTP ${res.status}`, status: res.status })
          return
        }

        // Save token + status
        if (data?.token) {
          await saveTokenEverywhere(data.token)
          await chrome.storage.local.set({
            _ch_status: buildCachedStatus(data),
          })
        }

        sendResponse({ ok: true, ...data })
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e))
        sendResponse({ ok: false, error: err.message || String(err) })
      }
    })()
    return true
  }

  // --- Check subscription status ---
  if (msg.type === '__fen_stockfish_status__') {
    ;(async () => {
      try {
        const token = await getToken(msg?.extensionToken)
        if (!token) {
          sendResponse({ ok: false, error: 'no_token' })
          return
        }

        const res = await fetch(`${BACKEND_URL}/status`, {
          method: 'GET',
          headers: { 'x-chess-token': token },
        })

        const data = await json(res)
        if (!res.ok) {
          sendResponse({ ok: false, error: data?.error || `HTTP ${res.status}`, status: res.status })
          return
        }

        // Update cached status
        await chrome.storage.local.set({
          _ch_status: buildCachedStatus(data),
        })

        sendResponse({ ok: true, ...data })
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e))
        sendResponse({ ok: false, error: err.message || String(err) })
      }
    })()
    return true
  }

  // --- Bootstrap session on script load (register/update + status) ---
  if (msg.type === '__fen_stockfish_bootstrap__') {
    ;(async () => {
      try {
        const token = await getToken(msg?.extensionToken)
        if (!token) {
          sendResponse({ ok: false, error: 'no_token' })
          return
        }

        const checkoutCountry = getCheckoutCountry(msg)
        const acceptLanguage = getAcceptLanguage(msg)
        const headers = {
          'content-type': 'application/json',
          'x-chess-token': token,
        }
        if (checkoutCountry) headers['x-country-code'] = checkoutCountry
        if (acceptLanguage) headers['x-client-accept-language'] = acceptLanguage

        const payload = {
          platform: msg?.platform || null,
          platformUserId: msg?.platformUserId || null,
          username: msg?.username || msg?.user || null,
          country: checkoutCountry || null,
          language: normalizeLanguageTag(msg?.language || acceptLanguage),
          rating: msg?.rating || null,
          extensionToken: token,
        }

        const res = await fetch(`${BACKEND_URL}/bootstrap`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        })

        const data = await json(res)
        if (!res.ok) {
          sendResponse({ ok: false, error: data?.error || `HTTP ${res.status}`, status: res.status })
          return
        }

        if (data?.token) {
          await saveTokenEverywhere(data.token)
          await chrome.storage.local.set({
            _ch_status: buildCachedStatus(data),
          })
        }

        sendResponse({ ok: true, ...data })
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e))
        sendResponse({ ok: false, error: err.message || String(err) })
      }
    })()
    return true
  }

  // --- Create checkout session and open in new tab ---
  if (msg.type === '__fen_stockfish_checkout__') {
    ;(async () => {
      try {
        const token = await getToken(msg?.extensionToken)
        if (!token) {
          sendResponse({ ok: false, error: 'no_token' })
          return
        }

        const checkoutCountry = getCheckoutCountry(msg)
        const acceptLanguage = getAcceptLanguage(msg)
        const payload = {
          extensionToken: token,
          country: checkoutCountry || null,
          acceptLanguage: acceptLanguage || null,
          promo: msg?.promo === true,
        }
        const headers = {
          'content-type': 'application/json',
          'x-chess-token': token,
        }
        if (checkoutCountry) headers['x-country-code'] = checkoutCountry
        if (acceptLanguage) headers['x-client-accept-language'] = acceptLanguage

        const res = await fetch(`${BACKEND_URL}/checkout`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        })

        const data = await json(res)
        if (!res.ok || !data?.url) {
          sendResponse({
            ok: false,
            error: data?.error || 'checkout failed',
            status: res.status,
            reason: data?.reason || null,
            code: data?.code || null,
            type: data?.type || null,
          })
          return
        }

        chrome.tabs.create({ url: data.url })
        sendResponse({ ok: true, url: data.url })
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e))
        sendResponse({ ok: false, error: err.message || String(err) })
      }
    })()
    return true
  }

  // --- Feature usage (batched by content script) ---
  if (msg.type === '__fen_stockfish_feature_usage__') {
    ;(async () => {
      try {
        const token = await getToken(msg?.extensionToken)
        if (!token) {
          sendResponse({ ok: false, error: 'no_token' })
          return
        }

        const acceptLanguage = getAcceptLanguage(msg)
        const language = normalizeLanguageTag(msg?.language || acceptLanguage)
        const location = getCheckoutCountry(msg)
        const featureCounters = sanitizeFeatureCounters(msg?.featureCounters)
        const featureState = sanitizeFeatureState(msg?.featureState)
        if (language && !featureState.language) {
          featureState.language = language
        }

        const headers = {
          'content-type': 'application/json',
          'x-chess-token': token,
        }
        if (location) headers['x-country-code'] = location
        if (acceptLanguage) headers['x-client-accept-language'] = acceptLanguage

        const payload = {
          extensionToken: token,
          platform: typeof msg?.platform === 'string' ? msg.platform : null,
          username: typeof msg?.username === 'string' ? msg.username : null,
          language: language || null,
          location: location || null,
          featureCounters,
          featureState,
        }

        const res = await fetch(`${BACKEND_URL}/feature-usage`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        })

        if (!res.ok) {
          const data = await json(res)
          sendResponse({
            ok: false,
            error: data?.error || `HTTP ${res.status}`,
            status: res.status,
          })
          return
        }

        sendResponse({ ok: true })
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e))
        sendResponse({ ok: false, error: err.message || String(err) })
      }
    })()
    return true
  }

  // --- Analyze player's own move (premium-only backend gate) ---
  if (msg.type === '__fen_stockfish_analyze_move__') {
    ;(async () => {
      try {
        const token = await getToken(msg?.extensionToken)
        if (!token) {
          sendResponse({ ok: false, error: 'no_token' })
          return
        }

        const payload = {
          fenBefore: typeof msg?.fenBefore === 'string' ? msg.fenBefore : null,
          fenAfter: typeof msg?.fenAfter === 'string' ? msg.fenAfter : null,
          moveUci: typeof msg?.moveUci === 'string' ? msg.moveUci : null,
          platform: typeof msg?.platform === 'string' ? msg.platform : null,
          username: typeof msg?.username === 'string' ? msg.username : null,
          depth: Number.isFinite(Number(msg?.depth)) ? Number(msg.depth) : null,
          timeoutMs: Number.isFinite(Number(msg?.timeoutMs)) ? Number(msg.timeoutMs) : null,
        }

        const res = await fetch(`${BACKEND_URL}/analyze-move`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-chess-token': token,
          },
          body: JSON.stringify(payload),
        })
        const data = await json(res)
        if (!res.ok) {
          sendResponse({
            ok: false,
            error: data?.error || `HTTP ${res.status}`,
            status: res.status,
          })
          return
        }
        sendResponse({ ok: true, analysis: data?.analysis || null })
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e))
        sendResponse({ ok: false, error: err.message || String(err) })
      }
    })()
    return true
  }

  // --- Best move (with token auth) ---
  if (msg.type === '__fen_stockfish_bestmove__') {
    ;(async () => {
      const fen = typeof msg.fen === 'string' ? msg.fen.trim() : ''
      const rawPositionMode =
        typeof msg.positionMode === 'string' ? msg.positionMode.trim().toLowerCase() : 'fen'
      const uciMoves = sanitizeUciMoves(msg.uciMoves)
      const useUciMoves = rawPositionMode === 'uci' && uciMoves.length > 0
      const requestedDepth = Number(msg.depth)
      const requestedMultipv = Number(msg.multipv)
      const requestedStyleMode = normalizeStyleMode(msg.styleMode, 'default')
      const showEnemyBestMove = msg.showEnemyBestMove === true || msg.showEnemyBestMove === 1 || msg.showEnemyBestMove === '1'
      const isEnemyTurn = msg.isEnemyTurn === true || msg.isEnemyTurn === 1 || msg.isEnemyTurn === '1'
      const timeoutMs = Number.isFinite(msg.timeoutMs)
        ? Math.min(60_000, Math.max(250, Math.floor(msg.timeoutMs)))
        : 5_000
      const requestTimeoutMs = useUciMoves
        ? Math.min(60_000, Math.max(12_000, timeoutMs))
        : timeoutMs

      if (!fen && !useUciMoves) {
        sendResponse({ ok: false, error: 'fen vazio' })
        return
      }

      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), requestTimeoutMs)

      try {
        const token = await getToken(msg?.extensionToken)
        if (!token) {
          sendResponse({ ok: false, error: 'no_token' })
          return
        }
        const cachedStatus = await readCachedStatus()
        const premium = hasPremiumAccess(cachedStatus)
        const depth = clampDepthForPlan(requestedDepth, premium)
        const multipv = clampMultipvForPlan(requestedMultipv, premium)
        const styleMode = clampStyleModeForPlan(requestedStyleMode, premium)
        const headers = { 'content-type': 'application/json' }
        headers['x-chess-token'] = token

        const username =
          typeof msg.username === 'string' && msg.username.trim()
            ? msg.username.trim()
            : null

        const payload = {
          depth,
          multipv,
          styleMode,
          showEnemyBestMove,
          isEnemyTurn,
          timeoutMs: requestTimeoutMs
        }
        if (useUciMoves) {
          payload.positionMode = 'uci'
          payload.uciMoves = uciMoves
          if (fen) payload.fen = fen
        } else {
          payload.fen = fen
        }
        if (username) payload.username = username
        let res = await fetch(`${BACKEND_URL}/bestmove`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        })
        let data = await json(res)
        const hasUciBestmove =
          data && typeof data === 'object' && typeof data.bestmove === 'string' && data.bestmove.trim()
        const shouldFallbackToFen =
          useUciMoves && fen && (!res.ok || !hasUciBestmove)
        if (shouldFallbackToFen) {
          const fallbackPayload = {
            fen,
            depth,
            multipv,
            styleMode,
            showEnemyBestMove,
            isEnemyTurn,
            timeoutMs: requestTimeoutMs
          }
          if (username) fallbackPayload.username = username
          res = await fetch(`${BACKEND_URL}/bestmove`, {
            method: 'POST',
            headers,
            body: JSON.stringify(fallbackPayload),
            signal: controller.signal,
          })
          data = await json(res)
        }
        if (!res.ok) {
          const errMsg =
            (data && typeof data === 'object' && typeof data.error === 'string' && data.error) ||
            `HTTP ${res.status}`
          sendResponse({ ok: false, error: errMsg, status: res.status })
          return
        }

        const bestmove =
          data && typeof data === 'object' && typeof data.bestmove === 'string'
            ? data.bestmove
            : null
        const san =
          data && typeof data === 'object' && typeof data.san === 'string' ? data.san : null
        const uci =
          data && typeof data === 'object' && typeof data.uci === 'string' ? data.uci : null
        const bestmoveUci =
          data && typeof data === 'object' && typeof data.bestmoveUci === 'string'
            ? data.bestmoveUci
            : null
        const bestmoveSan =
          data && typeof data === 'object' && typeof data.bestmoveSan === 'string'
            ? data.bestmoveSan
            : null
        const score = data && typeof data === 'object' ? data.score ?? null : null
        const lines = data && typeof data === 'object' && Array.isArray(data.lines) ? data.lines : []
        const requestsToday =
          data && typeof data === 'object'
            ? pickFirstFinite(
                data.requestsToday,
                data.suggestionsToday,
                data.requestsUsedToday,
                data.usageToday
              )
            : null
        const dailyLimit =
          data && typeof data === 'object'
            ? pickFirstFinite(data.dailyLimit, data.requestsDailyLimit, data.suggestionsDailyLimit)
            : null
        const requestsRemaining =
          data && typeof data === 'object'
            ? pickFirstFinite(data.requestsRemaining, data.suggestionsRemaining, data.dailyRemaining)
            : null
        const limitReached = isUsageLimitReached({
          premium,
          requestsToday,
          dailyLimit,
          requestsRemaining,
        })
        if (limitReached) {
          sendResponse({
            ok: false,
            error: 'daily_limit_reached',
            status: 403,
            limitReached: true,
            requestsToday,
            dailyLimit,
            requestsRemaining,
          })
          return
        }
        sendResponse({
          ok: true,
          bestmove,
          san,
          uci,
          bestmoveUci,
          bestmoveSan,
          score,
          lines,
          styleMode:
            data && typeof data === 'object' && typeof data.styleMode === 'string'
              ? data.styleMode
              : styleMode,
          requestsToday,
          dailyLimit,
          requestsRemaining,
        })
      } catch (e) {
        const err =
          e instanceof Error
            ? e.name === 'AbortError'
              ? new Error('timeout falando com backend')
              : e
            : new Error(String(e))
        sendResponse({ ok: false, error: err.message || String(err) })
      } finally {
        clearTimeout(timeout)
      }
    })()

    return true
  }
})
