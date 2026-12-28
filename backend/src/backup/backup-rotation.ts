export interface BackupFolder {
  prefix: string;
  pattern: RegExp;
  keep: number;
}

export const DAILY_FOLDER: BackupFolder = {
  prefix: 'backups/daily/',
  pattern: /^backups\/daily\/odell-\d{4}-\d{2}-\d{2}\.bin$/,
  keep: 30,
};

export const MONTHLY_FOLDER: BackupFolder = {
  prefix: 'backups/monthly/',
  pattern: /^backups\/monthly\/odell-\d{4}-\d{2}\.bin$/,
  keep: 12,
};

export function dailyName(dayKey: string): string {
  return `${DAILY_FOLDER.prefix}odell-${dayKey}.bin`;
}

export function monthlyName(dayKey: string): string {
  return `${MONTHLY_FOLDER.prefix}odell-${dayKey.slice(0, 7)}.bin`;
}

export function isBackupName(name: string): boolean {
  return DAILY_FOLDER.pattern.test(name) || MONTHLY_FOLDER.pattern.test(name);
}

/** Copias sobrantes. Lo que no cumple el patrón exacto no se toca. */
export function expiredBackups(
  names: string[],
  folder: BackupFolder,
): string[] {
  return names
    .filter((name) => folder.pattern.test(name))
    .sort()
    .reverse()
    .slice(folder.keep);
}
