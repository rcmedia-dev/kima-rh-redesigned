-- ─────────────────────────────────────────────────────────────────────────────
-- Kima RH — migração 4: resultado detalhado do motor salarial.
-- Guarda o cálculo completo (bases, INSS, IRT, faltas, atrasos e breakdown)
-- como JSON para recibos e auditoria, sem fixar o esquema a cada nova rubrica.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE payroll_entries ADD COLUMN calculation_json TEXT;
