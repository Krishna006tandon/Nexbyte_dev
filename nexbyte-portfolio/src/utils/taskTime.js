export function isActivelyTimedTask(task) {
  const st = String(task?.status || '').trim().toLowerCase();
  return st === 'in-progress' || st === 'in progress';
}

export function getLiveTaskSeconds(task, nowMs = Date.now()) {
  const base = Math.max(0, Number(task?.totalActiveSeconds || 0));
  if (!isActivelyTimedTask(task)) return base;
  const since = task?.lastStatusChangedAt || task?.startedAt;
  if (!since) return base;
  const sinceMs = new Date(since).getTime();
  if (Number.isNaN(sinceMs)) return base;
  return base + Math.max(0, Math.floor((nowMs - sinceMs) / 1000));
}

export function formatClockDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds || 0)));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
