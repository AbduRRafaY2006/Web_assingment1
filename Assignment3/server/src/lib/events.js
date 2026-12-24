import { EventEmitter } from 'node:events';

export const queueEvents = new EventEmitter();
queueEvents.setMaxListeners(0);

// Screens must also refetch when a hold runs out, although nobody pressed anything. Queries compare
// heldUntil with the clock, so a restart only costs this refresh and never the order of the queue.
export function announceAt(date, kind, label) {
  setTimeout(() => queueChanged(kind, label), Math.max(0, date.getTime() - Date.now()) + 50).unref();
}

export function queueChanged(kind, label) {
  queueEvents.emit('change', { kind, label, at: new Date().toISOString() });
}
