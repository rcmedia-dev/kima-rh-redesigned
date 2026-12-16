import { describe, expect, it } from 'vitest';
import { computeAttendance } from '../computeAttendance';

const dates = ['2026-10-01', '2026-10-02', '2026-10-05'];

describe('computeAttendance', () => {
  it('só marca atraso depois do início mais a tolerância da escala', () => {
    const summary = computeAttendance({
      dates,
      days: {
        '2026-10-01': { in: '08:15', out: '17:00' },
        '2026-10-02': { in: '08:16', out: '17:00' },
        '2026-10-05': { in: '08:00', out: '17:00' },
      },
      toleranceMinutes: 15,
    });

    expect(summary.days[0].late).toBe(false);
    expect(summary.days[0].lateMinutes).toBe(0);
    expect(summary.days[1].late).toBe(true);
    expect(summary.days[1].lateMinutes).toBe(1);
    expect(summary.lateDays).toBe(1);
    expect(summary.lateMinutes).toBe(1);
  });

  it('usa a tolerância da escala do dia, que pode ser diferente', () => {
    const summary = computeAttendance({
      dates,
      days: { '2026-10-01': { in: '08:20', out: '17:00' } },
      shiftForDate: (date) =>
        date === '2026-10-01' ? { startTime: '08:00', toleranceMinutes: 5 } : null,
    });
    expect(summary.days[0].lateMinutes).toBe(15);
  });

  it('separa faltas justificadas, faltas e só uma marcação', () => {
    const summary = computeAttendance({
      dates,
      days: {
        '2026-10-01': { in: '08:00', out: null },
      },
      justifications: { '2026-10-02': 'Doença' },
    });

    expect(summary.oneMarkDays).toBe(1);
    expect(summary.justifiedAbsentDays).toBe(1);
    expect(summary.unjustifiedAbsentDays).toBe(1);
    expect(summary.absentDays).toBe(2);
    expect(summary.days.find((day) => day.date === '2026-10-02')?.justification).toBe('Doença');
  });
});
