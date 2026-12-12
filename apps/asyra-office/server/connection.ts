export type Request = (method: string, params: object) => Promise<unknown>
export class SourceRejection extends Error {}

/** Codex app-server uses one JSON-RPC message per WebSocket frame. */
export async function connect(
  port: number,
  receive: (packet: Record<string, unknown>) => void
) {
  const socket = new WebSocket('ws://127.0.0.1:' + port)
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >()
  let sequence = 0

  const close = () => {
    socket.close()
    for (const call of pending.values()) {
      call.reject(new Error('Connection closed'))
    }

    pending.clear()
  }

  socket.onclose = close
  socket.onerror = close
  socket.onmessage = ({ data }) => {
    if (typeof data !== 'string' || data.length > 8 * 1024 * 1024) {
      return close()
    }

    try {
      const packet = JSON.parse(data)

      if (packet.method) {
        receive(packet)

        return
      }

      const call = pending.get(packet.id)

      if (!call) {
        return close()
      }

      pending.delete(packet.id)
      if (packet.error) {
        call.reject(new SourceRejection('Source rejected the request'))
      } else {
        call.resolve(packet.result)
      }
    } catch {
      close()
    }
  }

  const request: Request = async (method, params) => {
    if (socket.readyState !== WebSocket.OPEN) {
      throw new Error('Offline')
    }

    const id = ++sequence
    const deadline = setTimeout(close, 8000)

    try {
      return await new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject })
        socket.send(JSON.stringify({ id, method, params }))
      })
    } finally {
      clearTimeout(deadline)
      pending.delete(id)
    }
  }

  try {
    const deadline = setTimeout(close, 8000)

    try {
      await new Promise<void>((resolve, reject) => {
        socket.onopen = () => resolve()
        socket.addEventListener('error', () => reject(Error('Offline')), {
          once: true
        })
        socket.addEventListener('close', () => reject(Error('Offline')), {
          once: true
        })
      })
    } finally {
      clearTimeout(deadline)
    }

    await request('initialize', {
      clientInfo: { name: 'office-review', version: '1' },
      capabilities: { experimentalApi: true }
    })
    socket.send(JSON.stringify({ method: 'initialized' }))

    return {
      request,
      close,

      get closed() {
        return socket.readyState !== WebSocket.OPEN
      }
    }
  } catch (error) {
    close()
    throw error
  }
}
