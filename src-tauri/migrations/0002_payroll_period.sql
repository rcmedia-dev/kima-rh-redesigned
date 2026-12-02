-- ─────────────────────────────────────────────────────────────────────────────
-- Kima RH — migração 2: período e data de pagamento na folha.
-- Necessária para unicidade (funcionário, período) e imutabilidade de pagos.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE payroll_entries ADD COLUMN period TEXT NOT NULL DEFAULT '';
ALTER TABLE payroll_entries ADD COLUMN paid_at TEXT;

-- Lançamentos antigos herdam o mês de criação como período inicial.
UPDATE payroll_entries
SET period = substr(created_at, 1, 7)
WHERE period = '';

CREATE INDEX IF NOT EXISTS ix_payroll_period ON payroll_entries (tenant_id, period);
CREATE INDEX IF NOT EXISTS ix_payroll_employee_period
  ON payroll_entries (tenant_id, employee_id, period);
