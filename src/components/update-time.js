export function lastRefreshLabel(value) {
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return '上次刷新 暂无记录';
  const pad = number => String(number).padStart(2, '0');
  return `上次刷新 ${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
