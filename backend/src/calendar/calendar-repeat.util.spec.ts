import { CalendarRepeat } from '../common/enums';
import { CalendarEntry } from '../common/interfaces';
import { expandEntryDates } from './calendar-repeat.util';

function monthly(date: string): CalendarEntry {
  return {
    date,
    repeat: CalendarRepeat.MONTHLY,
    weekdays: [],
  } as unknown as CalendarEntry;
}

describe('expandEntryDates (mensual)', () => {
  it('un día 31 cae el último día de los meses cortos', () => {
    expect(
      expandEntryDates(monthly('2026-01-31'), '2026-01-01', '2026-05-31'),
    ).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
  });

  it('un día 29 cae el 29 de febrero en año bisiesto y el 28 si no', () => {
    expect(
      expandEntryDates(monthly('2027-12-29'), '2028-02-01', '2028-02-29'),
    ).toEqual(['2028-02-29']);
    expect(
      expandEntryDates(monthly('2026-01-29'), '2026-02-01', '2026-03-31'),
    ).toEqual(['2026-02-28', '2026-03-29']);
  });

  it('un día común no cambia', () => {
    expect(
      expandEntryDates(monthly('2026-01-15'), '2026-01-01', '2026-03-31'),
    ).toEqual(['2026-01-15', '2026-02-15', '2026-03-15']);
  });
});
