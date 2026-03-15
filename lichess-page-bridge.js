(() => {
  if (!window.location.hostname.includes('lichess')) return

  const CHANNEL = '__chess_helper_lichess_bridge__'
  const REQUEST_ACTION = 'move'
  const RESPONSE_ACTION = 'move_result'

  const isLichessSocket = (ws) => {
    if (!ws || typeof ws.send !== 'function') return false
    const url = String(ws.url || '')
    return /(^|\/\/)(socket\d*\.)?lichess\.org([/:]|$)/i.test(url)
  }

  const patchWebSocketCapture = () => {
    if (typeof WebSocket !== 'function') return false
    const proto = WebSocket.prototype
    if (!proto || proto.__chessHelperWsPatched) return true

    const originalSend = proto.send
    proto.send = function(...args) {
      try {
        if (isLichessSocket(this)) window._ws = this
      } catch {}
      return originalSend.apply(this, args)
    }

    proto.__chessHelperWsPatched = true
    proto._patched = true
    return true
  }

  const subscribeToMoveLatency = () => {
    try {
      const subscribe = window.lichess?.socket?.subscribeToMoveLatency
      if (typeof subscribe !== 'function') return false
      subscribe.call(window.lichess.socket)
      return true
    } catch {
      return false
    }
  }

  const getOpenSocket = () => {
    const ws = window._ws
    if (!isLichessSocket(ws)) return null
    if (ws.readyState !== 1) return null
    return ws
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  const waitForSocket = async (timeoutMs = 1800) => {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      patchWebSocketCapture()
      subscribeToMoveLatency()
      const ws = getOpenSocket()
      if (ws) return ws
      await sleep(60)
    }
    return null
  }

  const sendMove = async (uci) => {
    if (typeof uci !== 'string' || uci.length < 4) return false
    const ws = getOpenSocket() || await waitForSocket(2000)
    if (!ws) return false

    try {
      ws.send(JSON.stringify({ t: 'move', d: { u: uci, b: 1 } }))
      return true
    } catch {
      return false
    }
  }

  const reply = (requestId, ok, error = '') => {
    window.postMessage(
      {
        channel: CHANNEL,
        action: RESPONSE_ACTION,
        requestId,
        ok: !!ok,
        error: String(error || ''),
      },
      '*'
    )
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window) return
    const data = event?.data
    if (!data || data.channel !== CHANNEL || data.action !== REQUEST_ACTION) return

    Promise.resolve(sendMove(data.uci))
      .then((ok) => reply(data.requestId, ok))
      .catch((e) => reply(data.requestId, false, e?.message || e))
  })

  patchWebSocketCapture()
  subscribeToMoveLatency()
})()
