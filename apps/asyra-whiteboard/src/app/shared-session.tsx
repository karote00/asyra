import { useSyncExternalStore } from 'react'
import type { RoomSession } from '../collaboration/provider'
import type { BoardController } from '../controllers/board'
import { useView } from './hooks'

export function SharedStatus({ room }: { room: RoomSession }) {
  const status = useSyncExternalStore(room.status.subscribe, room.status.get)

  return (
    <span
      role="status"
      aria-label="Shared status"
      title={status}
      className="block max-w-44 truncate text-[10px] text-slate-500"
    >
      {status}
    </span>
  )
}

export function PeerCursors({
  room,
  controller
}: {
  room: RoomSession
  controller: BoardController
}) {
  const peers = useSyncExternalStore(room.peers.subscribe, room.peers.get)
  const camera = useView(controller, 'camera'),
    zoom = useView(controller, 'zoom')

  return (
    <div
      className="pointer-events-none absolute inset-0"
      aria-label="Collaborator cursors"
    >
      {peers.map((peer) => (
        <span
          key={peer.actor}
          data-peer-cursor={peer.actor}
          className="absolute rounded bg-fuchsia-600 px-1 text-xs text-white"
          style={{
            left: camera.x + peer.x * zoom,
            top: camera.y + peer.y * zoom
          }}
        >
          ↖ Collaborator
        </span>
      ))}
    </div>
  )
}
