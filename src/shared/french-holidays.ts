export interface LegalHoliday {
  holidayDate: string;
  label: string;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Dimanche de Pâques (algorithme de Meeus/Jones/Butcher, calendrier grégorien). */
export function easterSundayUtc(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function addUtcDays(date: Date, days: number): string {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return isoDate(copy.getUTCFullYear(), copy.getUTCMonth() + 1, copy.getUTCDate());
}

/**
 * Jours fériés légaux français pour une année donnée.
 * `includeAlsaceMoselle` ajoute le Vendredi saint et le 26 décembre (régimes locaux).
 */
export function getFrenchLegalHolidays(
  year: number,
  options: { includeAlsaceMoselle?: boolean } = {},
): LegalHoliday[] {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) {
    throw new Error('Année invalide pour le calcul des jours fériés.');
  }
  const easter = easterSundayUtc(year);
  const holidays: LegalHoliday[] = [
    { holidayDate: isoDate(year, 1, 1), label: "Jour de l'an" },
    { holidayDate: addUtcDays(easter, 1), label: 'Lundi de Pâques' },
    { holidayDate: isoDate(year, 5, 1), label: 'Fête du Travail' },
    { holidayDate: isoDate(year, 5, 8), label: 'Victoire 1945' },
    { holidayDate: addUtcDays(easter, 39), label: 'Ascension' },
    { holidayDate: addUtcDays(easter, 50), label: 'Lundi de Pentecôte' },
    { holidayDate: isoDate(year, 7, 14), label: 'Fête nationale' },
    { holidayDate: isoDate(year, 8, 15), label: 'Assomption' },
    { holidayDate: isoDate(year, 11, 1), label: 'Toussaint' },
    { holidayDate: isoDate(year, 11, 11), label: 'Armistice 1918' },
    { holidayDate: isoDate(year, 12, 25), label: 'Noël' },
  ];
  if (options.includeAlsaceMoselle) {
    holidays.push(
      { holidayDate: addUtcDays(easter, -2), label: 'Vendredi saint (Alsace-Moselle)' },
      { holidayDate: isoDate(year, 12, 26), label: 'Saint-Étienne (Alsace-Moselle)' },
    );
  }
  return holidays.sort((a, b) => a.holidayDate.localeCompare(b.holidayDate));
}
