-- ─────────────────────────────────────────────────────────────────────────────
-- Kima RH — Fase 1: identidade do colaborador e fluxo de folha.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE employees ADD COLUMN employee_number TEXT NOT NULL DEFAULT '';
ALTER TABLE employees ADD COLUMN nif TEXT NOT NULL DEFAULT '';

ALTER TABLE payroll_entries ADD COLUMN overtime REAL NOT NULL DEFAULT 0;
ALTER TABLE payroll_entries ADD COLUMN absence_deductions REAL NOT NULL DEFAULT 0;
ALTER TABLE payroll_entries ADD COLUMN approved_at TEXT;
ALTER TABLE payroll_entries ADD COLUMN locked_at TEXT;
