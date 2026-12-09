import type {
  AttendancePointSettings,
  AttendanceRecord,
  CalendarEvent,
  Circular,
  Employee,
  LeaveBalance,
  LeaveRequest,
  PayrollEntry,
  Shift,
  ShiftAssignment,
} from '../lib/types';

export type PortalTab =
  | 'inicio'
  | 'ponto'
  | 'escalas'
  | 'ferias'
  | 'recibos'
  | 'perfil';

export interface PortalData {
  employee: Employee;
  today: string;
  todayRecord?: AttendanceRecord;
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  payroll: PayrollEntry[];
  events: CalendarEvent[];
  circulars: Circular[];
  shifts: Shift[];
  shiftAssignments: ShiftAssignment[];
  balance: LeaveBalance;
  pointSettings: AttendancePointSettings;
  workedMinutes: number;
}

export interface LeaveInput {
  type: LeaveRequest['type'];
  startDate: string;
  endDate: string;
  reason: string;
}

export interface ActionResultLike {
  ok: boolean;
  error?: string;
}
