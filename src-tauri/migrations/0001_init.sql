-- ─────────────────────────────────────────────────────────────────────────────
-- Kima RH — esquema local (SQLite), offline-first e multi-tenant.
-- Versão 1. Ver bd_implementation.md para o desenho completo.
-- ─────────────────────────────────────────────────────────────────────────────

-- Funcionários -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS employees (
  id             TEXT PRIMARY KEY,
  tenant_id      TEXT NOT NULL,
  name           TEXT NOT NULL,
  email          TEXT NOT NULL,
  phone          TEXT NOT NULL DEFAULT '',
  location       TEXT NOT NULL DEFAULT '',
  department     TEXT NOT NULL DEFAULT '',
  role           TEXT NOT NULL DEFAULT '',
  salary         REAL NOT NULL DEFAULT 0,
  status         TEXT NOT NULL,
  join_date      TEXT NOT NULL,
  contract       TEXT NOT NULL,
  notes          TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  deleted_at     TEXT,
  version        INTEGER NOT NULL DEFAULT 1,
  origin_device  TEXT,
  server_seq     TEXT
);
CREATE INDEX IF NOT EXISTS ix_employees_tenant_updated ON employees (tenant_id, updated_at);

-- Folha de pagamento ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payroll_entries (
  id             TEXT PRIMARY KEY,
  tenant_id      TEXT NOT NULL,
  employee_id    TEXT NOT NULL,
  employee       TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT '',
  department     TEXT NOT NULL DEFAULT '',
  salary         REAL NOT NULL DEFAULT 0,
  allowances     REAL NOT NULL DEFAULT 0,
  deductions     REAL NOT NULL DEFAULT 0,
  status         TEXT NOT NULL,
  notes          TEXT NOT NULL DEFAULT '',
  period         TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  deleted_at     TEXT,
  version        INTEGER NOT NULL DEFAULT 1,
  origin_device  TEXT,
  server_seq     TEXT
);
CREATE INDEX IF NOT EXISTS ix_payroll_tenant_updated ON payroll_entries (tenant_id, updated_at);
CREATE INDEX IF NOT EXISTS ix_payroll_employee ON payroll_entries (employee_id);

-- Departamentos (preparado para a fase seguinte) --------------------------------
CREATE TABLE IF NOT EXISTS departments (
  id             TEXT PRIMARY KEY,
  tenant_id      TEXT NOT NULL,
  name           TEXT NOT NULL,
  manager        TEXT NOT NULL DEFAULT '',
  budget         REAL NOT NULL DEFAULT 0,
  status         TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  deleted_at     TEXT,
  version        INTEGER NOT NULL DEFAULT 1,
  origin_device  TEXT,
  server_seq     TEXT
);
CREATE INDEX IF NOT EXISTS ix_departments_tenant_updated ON departments (tenant_id, updated_at);

-- Cargos (preparado para a fase seguinte) ---------------------------------------
CREATE TABLE IF NOT EXISTS roles (
  id             TEXT PRIMARY KEY,
  tenant_id      TEXT NOT NULL,
  name           TEXT NOT NULL,
  department     TEXT NOT NULL DEFAULT '',
  level          TEXT NOT NULL,
  salary         REAL NOT NULL DEFAULT 0,
  status         TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  deleted_at     TEXT,
  version        INTEGER NOT NULL DEFAULT 1,
  origin_device  TEXT,
  server_seq     TEXT
);
CREATE INDEX IF NOT EXISTS ix_roles_tenant_updated ON roles (tenant_id, updated_at);

-- Fila de alterações locais por enviar ------------------------------------------
CREATE TABLE IF NOT EXISTS outbox (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  client_change_id  TEXT NOT NULL UNIQUE,
  tenant_id         TEXT NOT NULL,
  entity            TEXT NOT NULL,
  entity_id         TEXT NOT NULL,
  op                TEXT NOT NULL CHECK (op IN ('upsert', 'delete')),
  payload           TEXT NOT NULL,
  base_version      INTEGER,
  created_at        TEXT NOT NULL,
  attempts          INTEGER NOT NULL DEFAULT 0,
  last_error        TEXT,
  UNIQUE (tenant_id, entity, entity_id, op)
);

-- Cursor e metadados de sincronização -------------------------------------------
CREATE TABLE IF NOT EXISTS sync_state (
  tenant_id  TEXT NOT NULL,
  key        TEXT NOT NULL,
  value      TEXT,
  PRIMARY KEY (tenant_id, key)
);

-- Diagnóstico -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sync_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id  TEXT NOT NULL,
  at         TEXT NOT NULL,
  direction  TEXT,
  status     TEXT,
  detail     TEXT
);
