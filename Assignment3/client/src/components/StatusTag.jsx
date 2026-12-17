import { STATUS_LABEL } from '../lib/format.js';

export function StatusTag({ status }) {
  return <span className={`tag tag-${status}`}>{STATUS_LABEL[status]}</span>;
}

export function PriorityTag() {
  return <span className="tag tag-priority">Priority</span>;
}
