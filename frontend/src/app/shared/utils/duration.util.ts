/** Las horas se guardan en decimal; se cargan y se muestran en h, min y s. */
export interface DurationParts {
  hours: number;
  minutes: number;
  seconds: number;
}

export function hoursToParts(value: number): DurationParts {
  const total = Math.round(Math.max(0, Number(value) || 0) * 3600);
  return {
    hours: Math.floor(total / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

export function partsToHours(parts: DurationParts): number {
  return (
    Math.round(
      parts.hours * 3600 + parts.minutes * 60 + parts.seconds,
    ) / 3600
  );
}

/** «4 h 12 min», «27 min», «1 h 5 s». Sin tiempo: «0 min». */
export function formatDuration(value: number | null | undefined): string {
  const { hours, minutes, seconds } = hoursToParts(Number(value) || 0);
  const parts: string[] = [];
  if (hours) parts.push(`${hours.toLocaleString('es-AR')} h`);
  if (minutes) parts.push(`${minutes} min`);
  if (seconds) parts.push(`${seconds} s`);
  return parts.join(' ') || '0 min';
}
