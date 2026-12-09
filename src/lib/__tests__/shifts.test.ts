import { describe, expect, it } from 'vitest';
import { shiftHours } from '../shifts';

describe('shiftHours', () => {
  it('desconta a pausa da jornada diária e projeta a semana', () => {
    const hours = shiftHours({
      startTime: '08:00',
      endTime: '17:00',
      breakMinutes: 60,
      days: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
    });

    expect(hours).toEqual({ dailyMinutes: 480, dailyHours: 8, weeklyHours: 40 });
  });

  it('calcula turnos noturnos que terminam no dia seguinte', () => {
    const hours = shiftHours({
      startTime: '22:00',
      endTime: '06:00',
      breakMinutes: 60,
      days: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
    });

    expect(hours.dailyHours).toBe(7);
    expect(hours.weeklyHours).toBe(42);
  });

  it('não produz horas quando a pausa cobre a duração do turno', () => {
    const hours = shiftHours({
      startTime: '08:00',
      endTime: '09:00',
      breakMinutes: 60,
      days: ['Seg'],
    });

    expect(hours.dailyMinutes).toBe(0);
    expect(hours.weeklyHours).toBe(0);
  });
});
