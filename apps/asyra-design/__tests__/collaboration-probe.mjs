import process from 'node:process'
import console from 'node:console'
import { WebSocket } from 'ws'
import { Buffer } from 'node:buffer'
const mode = process.env.COLLABORATION_TEST_PROBE
const holdPeerCloseCleanup = mode === 'hold-close'
const holdPeerWriteCallbacks = mode === 'hold-write'
const injectPeerWriteCallbackError = mode === 'write-error'

if (
  !holdPeerCloseCleanup &&
  !holdPeerWriteCallbacks &&
  !injectPeerWriteCallbackError
) {
  throw Error('Expected a single peer behavior')
}

const originalSend = WebSocket.prototype.send
const originalEmit = WebSocket.prototype.emit
const heldCallbacks = []
const peerSockets = new Map()
const socketActors = new WeakMap()
const heldCloseActors = new Set()
const heldCloseEvents = new Map()
let releasePermits = 0
let stdinBuffer = ''

const flushHeldCallbacks = () => {
  while (releasePermits > 0 && heldCallbacks.length > 0) {
    releasePermits -= 1
    const release = heldCallbacks.shift()

    release()
    console.log('AI_COLLABORATION_SERVER_TEST_CALLBACK_RELEASED')
  }
}

if (holdPeerWriteCallbacks || holdPeerCloseCleanup) {
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk) => {
    stdinBuffer += chunk
    const commands = stdinBuffer.split(/\r?\n/)

    stdinBuffer = commands.pop() ?? ''
    for (const command of commands) {
      if (command === 'release') {
        releasePermits += 1
      }

      if (command.startsWith('hold-close:')) {
        const actorId = command.slice('hold-close:'.length)
        const socket = peerSockets.get(actorId)

        if (!socket) {
          console.log('AI_COLLABORATION_SERVER_TEST_PEER_NOT_FOUND ' + actorId)
          continue
        }

        heldCloseActors.add(actorId)
        socket.close(1000, 'test close cleanup hold')
        console.log(
          'AI_COLLABORATION_SERVER_TEST_PEER_NOT_OPEN ' +
            actorId +
            ' ' +
            socket.readyState
        )
      }

      if (command.startsWith('release-close:')) {
        const actorId = command.slice('release-close:'.length)
        const held = heldCloseEvents.get(actorId)

        if (!held) {
          continue
        }

        heldCloseEvents.delete(actorId)
        heldCloseActors.delete(actorId)
        Reflect.apply(originalEmit, held.socket, ['close', ...held.args])
        console.log('AI_COLLABORATION_SERVER_TEST_CLOSE_RELEASED ' + actorId)
      }
    }

    flushHeldCallbacks()
  })
}

if (holdPeerCloseCleanup) {
  WebSocket.prototype.emit = function (eventName, ...args) {
    if (eventName === 'message') {
      const [data, isBinary] = args

      if (!isBinary) {
        try {
          const message = JSON.parse(Buffer.from(data).toString('utf8'))
          const actorId = message?.identity?.actorId

          if (message?.type === 'hello' && typeof actorId === 'string') {
            peerSockets.set(actorId, this)
            socketActors.set(this, actorId)
          }
        } catch {
          // Non-JSON traffic does not identify a handshake actor.
        }
      }
    }

    const actorId = socketActors.get(this)

    if (eventName === 'close' && actorId && heldCloseActors.has(actorId)) {
      heldCloseEvents.set(actorId, { socket: this, args })
      console.log('AI_COLLABORATION_SERVER_TEST_CLOSE_HELD ' + actorId)

      return false
    }

    return Reflect.apply(originalEmit, this, [eventName, ...args])
  }
}

WebSocket.prototype.send = function (data, options, callback) {
  if (typeof callback !== 'function' || typeof data === 'string') {
    return Reflect.apply(originalSend, this, arguments)
  }

  return originalSend.call(this, data, options, (error) => {
    if (injectPeerWriteCallbackError) {
      callback(error ?? new Error('injected peer write callback failure'))

      return
    }

    if (!holdPeerWriteCallbacks) {
      callback(error)

      return
    }

    heldCallbacks.push(() => callback(error))
    flushHeldCallbacks()
  })
}
