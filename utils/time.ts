export function formatTime(date: Date, seconds = false) {
  const parts = [date.getHours(), date.getMinutes()];
  if (seconds) parts.push(date.getSeconds());
  return parts.map(value => String(value).padStart(2, "0")).join(":");
}

export function formatDateTime(date: Date) {
  return date.toLocaleDateString("id-ID") + " " + formatTime(date);
}
