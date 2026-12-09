const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Formats an RFC 3339 timestamp from the API for display. */
export const formatDateTime = (value: string | null | undefined) =>
  value ? dateTimeFormat.format(new Date(value)) : '—';

const byteUnits = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

/** Formats a byte count with binary units, for example 1536 → "1.5 KB". */
export const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < byteUnits.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  return `${value.toFixed(digits)} ${byteUnits[unit]}`;
};

/** Shortens a UUID for compact display. Show the full value in a title attribute. */
export const shortId = (id: string) => id.slice(0, 8);
