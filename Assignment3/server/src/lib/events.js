import { EventEmitter } from 'node:events';

export const queueEvents = new EventEmitter();
queueEvents.setMaxListeners(0);

export function queueChanged(kind, label) {
  queueEvents.emit('change', { kind, label, at: new Date().toISOString() });
}
