#!/usr/bin/env node
/**
 * Provisiona a base de dados do Appwrite para o Kima RH.
 *
 * Uso:
 *   npm run db:setup
 *
 * Requer no .env:
 *   VITE_APPWRITE_ENDPOINT
 *   VITE_APPWRITE_PROJECT_ID
 *   APPWRITE_API_KEY        (segredo — apenas server-side)
 *
 * O script é idempotente: pode ser executado várias vezes.
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// ── .env ─────────────────────────────────────────────────────────────────────
const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
  }
}

const ENDPOINT = process.env.VITE_APPWRITE_ENDPOINT;
const PROJECT = process.env.VITE_APPWRITE_PROJECT_ID;
const API_KEY = process.env.APPWRITE_API_KEY;

if (!ENDPOINT || !PROJECT || !API_KEY) {
  console.error('Faltam variáveis no .env: VITE_APPWRITE_ENDPOINT, VITE_APPWRITE_PROJECT_ID, APPWRITE_API_KEY');
  process.exit(1);
}

const DB_ID = 'kima_rh';
const DB_NAME = 'Kima RH';
// Tenant semeado: por omissão o do piloto. Novas empresas são criadas pela
// Function `provision-company`, não por este script.
const TEAM_ID = process.env.TENANT_ID?.trim() || 'kima-demo';
const TEAM_NAME = process.env.TENANT_NAME?.trim() || 'Kima RH (Demo)';
const MEDIA_BUCKET_ID = 'media';
const TENANT_DOC_ID = `tenant-${TEAM_ID}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, init = {}) {
  const res = await fetch(`${ENDPOINT}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Appwrite-Project': PROJECT,
      'X-Appwrite-Key': API_KEY,
      ...(init.headers ?? {}),
    },
  });

  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }

  if (!res.ok) {
    const error = new Error(`HTTP ${res.status} ${path}: ${body?.message ?? text}`);
    error.status = res.status;
    error.body = body;
    throw error;
  }

  return body;
}

/** Executa e ignora 409 (já existe). */
async function createOrIgnore(fn, label) {
  try {
    const result = await fn();
    console.log(`  ✓ ${label}`);
    return result;
  } catch (error) {
    if (error.status === 409) {
      console.log(`  = ${label} (já existe)`);
      return null;
    }
    throw error;
  }
}

// ── Definição do esquema ─────────────────────────────────────────────────────
const SYNC_ATTRS = [
  { type: 'integer', key: 'version', required: false, min: 0, max: 2147483647, default: 1 },
  { type: 'datetime', key: 'clientUpdatedAt', required: false },
  { type: 'datetime', key: 'deletedAt', required: false },
  { type: 'string', key: 'originDevice', size: 64, required: false },
];

const COLLECTIONS = [
  {
    id: 'tenants',
    name: 'Tenants',
    attributes: [
      { type: 'string', key: 'name', size: 128, required: true },
      { type: 'string', key: 'slug', size: 64, required: true },
      { type: 'string', key: 'teamId', size: 36, required: true },
      {
        type: 'enum',
        key: 'status',
        elements: ['Ativo', 'Inativo', 'Suspenso'],
        required: true,
      },
      // Logótipo publicado pelo desktop (URL do bucket `media`).
      { type: 'string', key: 'logoUrl', size: 512, required: false },
      ...SYNC_ATTRS,
    ],
    indexes: [{ key: 'ix_tenants_slug', type: 'unique', attributes: ['slug'], orders: ['ASC'] }],
  },
  {
    id: 'company_settings',
    name: 'Company settings',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      // CompanySettings serializadas em JSON.
      { type: 'string', key: 'data', size: 65535, required: true },
      ...SYNC_ATTRS,
    ],
    indexes: [
      {
        key: 'ix_company_settings_tenant',
        type: 'key',
        attributes: ['tenantId'],
        orders: ['ASC'],
      },
    ],
  },
  {
    id: 'payroll_rules',
    name: 'Payroll rules',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      // PayrollRulesConfig (versões + excepções) serializado em JSON.
      { type: 'string', key: 'data', size: 262144, required: true },
      ...SYNC_ATTRS,
    ],
    indexes: [
      {
        key: 'ix_payroll_rules_tenant',
        type: 'key',
        attributes: ['tenantId'],
        orders: ['ASC'],
      },
    ],
  },
  {
    id: 'activity',
    name: 'Activity log',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      { type: 'string', key: 'actor', size: 256, required: false },
      { type: 'string', key: 'message', size: 2048, required: true },
      // employee | leave | attendance | payroll | org | event | circular | settings
      { type: 'string', key: 'kind', size: 32, required: true },
      { type: 'datetime', key: 'at', required: true },
      ...SYNC_ATTRS,
    ],
    indexes: [
      {
        key: 'ix_activity_tenant_at',
        type: 'key',
        attributes: ['tenantId', 'at'],
        orders: ['ASC', 'DESC'],
      },
    ],
  },
  {
    id: 'departments',
    name: 'Departments',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      { type: 'string', key: 'name', size: 128, required: true },
      { type: 'string', key: 'manager', size: 128, required: false },
      { type: 'float', key: 'budget', required: false, min: 0, default: 0 },
      { type: 'enum', key: 'status', elements: ['Ativo', 'Inativo'], required: true },
      { type: 'string', key: 'description', size: 2048, required: false },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_departments_tenant_updated', type: 'key', attributes: ['tenantId', 'clientUpdatedAt'], orders: ['ASC', 'ASC'] },
      { key: 'ix_departments_tenant_name', type: 'key', attributes: ['tenantId', 'name'], orders: ['ASC', 'ASC'] },
    ],
  },
  {
    id: 'roles',
    name: 'Roles',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      { type: 'string', key: 'name', size: 128, required: true },
      { type: 'string', key: 'department', size: 128, required: false },
      {
        type: 'enum',
        key: 'level',
        elements: ['Júnior', 'Pleno', 'Sénior'],
        required: true,
      },
      { type: 'float', key: 'salary', required: false, min: 0, default: 0 },
      { type: 'enum', key: 'status', elements: ['Ativo', 'Inativo'], required: true },
      { type: 'string', key: 'description', size: 2048, required: false },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_roles_tenant_updated', type: 'key', attributes: ['tenantId', 'clientUpdatedAt'], orders: ['ASC', 'ASC'] },
      { key: 'ix_roles_tenant_name', type: 'key', attributes: ['tenantId', 'name'], orders: ['ASC', 'ASC'] },
    ],
  },
  {
    id: 'employees',
    name: 'Employees',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      { type: 'string', key: 'employeeNumber', size: 32, required: false },
      { type: 'string', key: 'nif', size: 32, required: false },
      { type: 'string', key: 'name', size: 128, required: true },
      { type: 'email', key: 'email', required: true },
      { type: 'string', key: 'phone', size: 32, required: false },
      { type: 'string', key: 'location', size: 128, required: false },
      { type: 'string', key: 'department', size: 128, required: false },
      { type: 'string', key: 'role', size: 128, required: false },
      { type: 'float', key: 'salary', required: false, min: 0, default: 0 },
      { type: 'enum', key: 'status', elements: ['Ativo', 'Inativo'], required: true },
      { type: 'datetime', key: 'joinDate', required: true },
      {
        type: 'enum',
        key: 'contract',
        elements: ['Efetivo', 'Contrato', 'Estágio'],
        required: true,
      },
      { type: 'string', key: 'notes', size: 4096, required: false },
      { type: 'string', key: 'accountUserId', size: 36, required: false },
      // Foto de perfil (URL do bucket `media`), sincronizada com o mobile.
      { type: 'string', key: 'photoUrl', size: 512, required: false },
      { type: 'datetime', key: 'birthDate', required: false },
      { type: 'enum', key: 'gender', elements: ['Masculino', 'Feminino', 'Outro'], required: false },
      {
        type: 'enum',
        key: 'maritalStatus',
        elements: ['Solteiro(a)', 'Casado(a)', 'Divorciado(a)', 'Viúvo(a)', 'União de facto'],
        required: false,
      },
      { type: 'string', key: 'nationality', size: 64, required: false },
      { type: 'string', key: 'birthPlace', size: 128, required: false },
      { type: 'string', key: 'niss', size: 32, required: false },
      {
        type: 'enum',
        key: 'documentType',
        elements: ['Bilhete de Identidade', 'Passaporte', 'Cartão de Residente'],
        required: false,
      },
      { type: 'string', key: 'documentNumber', size: 64, required: false },
      { type: 'datetime', key: 'documentIssuedAt', required: false },
      { type: 'datetime', key: 'documentExpiresAt', required: false },
      { type: 'string', key: 'workVisaNumber', size: 64, required: false },
      { type: 'datetime', key: 'workVisaExpiresAt', required: false },
      { type: 'string', key: 'province', size: 64, required: false },
      { type: 'string', key: 'municipality', size: 128, required: false },
      { type: 'string', key: 'address', size: 512, required: false },
      {
        type: 'enum',
        key: 'educationLevel',
        elements: [
          'Nenhum',
          'Ensino Primário',
          'I Ciclo',
          'II Ciclo',
          'Ensino Médio',
          'Licenciatura',
          'Mestrado',
          'Doutoramento',
        ],
        required: false,
      },
      { type: 'string', key: 'educationCourse', size: 128, required: false },
      { type: 'string', key: 'educationInstitution', size: 128, required: false },
      { type: 'string', key: 'educationCompletionYear', size: 4, required: false },
      { type: 'string', key: 'profession', size: 128, required: false },
      { type: 'string', key: 'professionalCategory', size: 128, required: false },
      { type: 'string', key: 'workCenter', size: 128, required: false },
      {
        type: 'enum',
        key: 'professionalSituation',
        elements: ['Ativo', 'Suspenso', 'Licença', 'Cessado'],
        required: false,
      },
      { type: 'integer', key: 'dailyHours', required: false, min: 0, max: 24 },
      { type: 'integer', key: 'weeklyHours', required: false, min: 0, max: 168 },
      { type: 'datetime', key: 'contractEndDate', required: false },
      { type: 'string', key: 'emergencyContactName', size: 128, required: false },
      { type: 'string', key: 'emergencyContactRelation', size: 64, required: false },
      { type: 'string', key: 'emergencyContactPhone', size: 32, required: false },
      { type: 'string', key: 'iban', size: 34, required: false },
      { type: 'integer', key: 'dependents', required: false, min: 0, max: 99 },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_employees_tenant_updated', type: 'key', attributes: ['tenantId', 'clientUpdatedAt'], orders: ['ASC', 'ASC'] },
      { key: 'ix_employees_tenant_email', type: 'key', attributes: ['tenantId', 'email'], orders: ['ASC', 'ASC'] },
      { key: 'ix_employees_account_user', type: 'key', attributes: ['accountUserId'], orders: ['ASC'] },
    ],
  },
  {
    id: 'invites',
    name: 'Invites',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      { type: 'string', key: 'employeeId', size: 36, required: true },
      { type: 'email', key: 'email', required: true },
      { type: 'string', key: 'tokenHash', size: 64, required: true },
      {
        type: 'enum',
        key: 'status',
        elements: ['Pendente', 'Aceite', 'Expirado', 'Revogado'],
        required: true,
      },
      { type: 'datetime', key: 'expiresAt', required: true },
      { type: 'string', key: 'createdBy', size: 36, required: true },
      { type: 'datetime', key: 'createdAt', required: true },
      { type: 'datetime', key: 'acceptedAt', required: false },
      { type: 'string', key: 'acceptedByUserId', size: 36, required: false },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_invites_tenant_status', type: 'key', attributes: ['tenantId', 'status'], orders: ['ASC', 'ASC'] },
      { key: 'ix_invites_tenant_created', type: 'key', attributes: ['tenantId', 'createdAt'], orders: ['ASC', 'DESC'] },
      { key: 'ix_invites_tenant_employee', type: 'key', attributes: ['tenantId', 'employeeId', 'createdAt'], orders: ['ASC', 'ASC', 'DESC'] },
      { key: 'ix_invites_token_hash', type: 'key', attributes: ['tokenHash'], orders: ['ASC'] },
    ],
  },
  {
    id: 'payroll_entries',
    name: 'Payroll Entries',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      { type: 'string', key: 'employeeId', size: 36, required: true },
      { type: 'string', key: 'employee', size: 128, required: true },
      { type: 'string', key: 'role', size: 128, required: false },
      { type: 'string', key: 'department', size: 128, required: false },
      { type: 'float', key: 'salary', required: false, min: 0, default: 0 },
      { type: 'float', key: 'allowances', required: false, min: 0, default: 0 },
      { type: 'float', key: 'deductions', required: false, min: 0, default: 0 },
      { type: 'float', key: 'overtime', required: false, min: 0, default: 0 },
      { type: 'float', key: 'absenceDeductions', required: false, min: 0, default: 0 },
      {
        type: 'enum',
        key: 'status',
        elements: ['Rascunho', 'Em revisão', 'Aprovado', 'Pago', 'Fechado', 'Pendente', 'Processado'],
        required: true,
      },
      { type: 'string', key: 'period', size: 7, required: false },
      { type: 'string', key: 'approvedAt', size: 32, required: false },
      { type: 'string', key: 'paidAt', size: 32, required: false },
      { type: 'string', key: 'lockedAt', size: 32, required: false },
      // PayrollCalculationResult serializado em JSON (INSS, IRT, faltas, etc.).
      { type: 'string', key: 'calculationJson', size: 65535, required: false },
      { type: 'string', key: 'notes', size: 2048, required: false },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_payroll_tenant_updated', type: 'key', attributes: ['tenantId', 'clientUpdatedAt'], orders: ['ASC', 'ASC'] },
      { key: 'ix_payroll_employee', type: 'key', attributes: ['employeeId'], orders: ['ASC'] },
      { key: 'ix_payroll_period', type: 'key', attributes: ['tenantId', 'employeeId', 'period'], orders: ['ASC', 'ASC', 'ASC'] },
    ],
  },
  {
    id: 'attendance_records',
    name: 'Attendance Records',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      { type: 'string', key: 'employeeId', size: 36, required: true },
      { type: 'string', key: 'employee', size: 128, required: true },
      { type: 'string', key: 'department', size: 128, required: false },
      { type: 'string', key: 'date', size: 32, required: true },
      { type: 'string', key: 'entry', size: 8, required: false },
      { type: 'string', key: 'exit', size: 8, required: false },
      {
        type: 'enum',
        key: 'status',
        elements: ['Presente', 'Atraso', 'Ausente', 'Férias'],
        required: true,
      },
      { type: 'string', key: 'notes', size: 2048, required: false },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_attendance_tenant_employee_date', type: 'key', attributes: ['tenantId', 'employeeId', 'date'], orders: ['ASC', 'ASC', 'DESC'] },
      { key: 'ix_attendance_tenant_date', type: 'key', attributes: ['tenantId', 'date'], orders: ['ASC', 'DESC'] },
    ],
  },
  {
    id: 'attendance_settings',
    name: 'Attendance Settings',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      {
        type: 'enum',
        key: 'method',
        elements: ['Biométrico', 'QR Code'],
        required: true,
      },
      { type: 'integer', key: 'qrValiditySeconds', required: false, min: 15, default: 60 },
      { type: 'boolean', key: 'autoDeductions', required: false, default: true },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_attendance_settings_tenant', type: 'key', attributes: ['tenantId'], orders: ['ASC'] },
    ],
  },
  {
    id: 'leave_requests',
    name: 'Leave Requests',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      { type: 'string', key: 'employeeId', size: 36, required: true },
      { type: 'string', key: 'employee', size: 128, required: true },
      { type: 'string', key: 'department', size: 128, required: false },
      {
        type: 'enum',
        key: 'type',
        elements: ['Férias', 'Médica', 'Maternidade', 'Pessoal', 'Sem vencimento'],
        required: true,
      },
      { type: 'string', key: 'startDate', size: 32, required: true },
      { type: 'string', key: 'endDate', size: 32, required: true },
      { type: 'integer', key: 'days', required: false, min: 0, default: 0 },
      { type: 'integer', key: 'workingDays', required: false, min: 0, default: 0 },
      {
        type: 'enum',
        key: 'status',
        elements: ['Pendente', 'Aprovada', 'Rejeitada'],
        required: true,
      },
      { type: 'string', key: 'reason', size: 2048, required: false },
      { type: 'string', key: 'attachmentName', size: 256, required: false },
      { type: 'string', key: 'decidedAt', size: 32, required: false },
      { type: 'string', key: 'decisionNote', size: 2048, required: false },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_leave_tenant_employee_start', type: 'key', attributes: ['tenantId', 'employeeId', 'startDate'], orders: ['ASC', 'ASC', 'DESC'] },
      { key: 'ix_leave_tenant_status', type: 'key', attributes: ['tenantId', 'status'], orders: ['ASC', 'ASC'] },
    ],
  },
  {
    id: 'shifts',
    name: 'Shifts',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      { type: 'string', key: 'name', size: 128, required: true },
      {
        type: 'enum',
        key: 'shift',
        elements: ['Manhã', 'Tarde', 'Noite'],
        required: true,
      },
      { type: 'string', key: 'days', size: 16, required: false, array: true },
      { type: 'string', key: 'department', size: 128, required: false },
      { type: 'string', key: 'startTime', size: 8, required: false },
      { type: 'string', key: 'endTime', size: 8, required: false },
      { type: 'integer', key: 'breakMinutes', required: false, min: 0, default: 60 },
      { type: 'integer', key: 'toleranceMinutes', required: false, min: 0, default: 10 },
      { type: 'integer', key: 'requiredHeadcount', required: false, min: 1, default: 1 },
      { type: 'string', key: 'employeeIds', size: 36, required: false, array: true },
      {
        type: 'enum',
        key: 'status',
        elements: ['Ativa', 'Inativa'],
        required: true,
      },
      { type: 'string', key: 'notes', size: 2048, required: false },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_shifts_tenant_status', type: 'key', attributes: ['tenantId', 'status'], orders: ['ASC', 'ASC'] },
      { key: 'ix_shifts_tenant_department', type: 'key', attributes: ['tenantId', 'department'], orders: ['ASC', 'ASC'] },
    ],
  },
  {
    id: 'shift_assignments',
    name: 'Shift Assignments',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      { type: 'string', key: 'shiftId', size: 36, required: true },
      { type: 'string', key: 'employeeId', size: 36, required: true },
      { type: 'string', key: 'date', size: 32, required: true },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_assignments_tenant_employee_date', type: 'key', attributes: ['tenantId', 'employeeId', 'date'], orders: ['ASC', 'ASC', 'ASC'] },
      { key: 'ix_assignments_tenant_date', type: 'key', attributes: ['tenantId', 'date'], orders: ['ASC', 'ASC'] },
      { key: 'ix_assignments_tenant_shift_date', type: 'key', attributes: ['tenantId', 'shiftId', 'date'], orders: ['ASC', 'ASC', 'ASC'] },
    ],
  },
  {
    id: 'events',
    name: 'Events',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      { type: 'string', key: 'title', size: 128, required: true },
      {
        type: 'enum',
        key: 'type',
        elements: ['Formação', 'Reunião', 'Entrevista', 'Evento interno', 'Avaliação'],
        required: true,
      },
      { type: 'string', key: 'date', size: 32, required: true },
      { type: 'string', key: 'startTime', size: 8, required: false },
      { type: 'string', key: 'endTime', size: 8, required: false },
      { type: 'string', key: 'location', size: 128, required: false },
      { type: 'string', key: 'responsible', size: 128, required: false },
      { type: 'string', key: 'participantIds', size: 36, required: false, array: true },
      { type: 'integer', key: 'participants', required: false, min: 0, default: 0 },
      {
        type: 'enum',
        key: 'status',
        elements: ['Confirmado', 'Pendente', 'Cancelado'],
        required: true,
      },
      { type: 'string', key: 'description', size: 2048, required: false },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_events_tenant_date', type: 'key', attributes: ['tenantId', 'date'], orders: ['ASC', 'ASC'] },
    ],
  },
  {
    id: 'circulars',
    name: 'Circulars',
    attributes: [
      { type: 'string', key: 'tenantId', size: 36, required: true },
      { type: 'string', key: 'title', size: 160, required: true },
      {
        type: 'enum',
        key: 'category',
        elements: ['Geral', 'Salários', 'Manutenção', 'RH', 'Urgente'],
        required: true,
      },
      { type: 'string', key: 'summary', size: 280, required: false },
      { type: 'string', key: 'bodyHtml', size: 500000, required: true },
      { type: 'string', key: 'bodyText', size: 20000, required: false },
      {
        type: 'enum',
        key: 'audienceType',
        elements: ['Todos', 'Departamentos', 'Colaboradores'],
        required: true,
      },
      { type: 'string', key: 'audienceDepartments', size: 128, required: false, array: true },
      { type: 'string', key: 'audienceEmployeeIds', size: 36, required: false, array: true },
      {
        type: 'enum',
        key: 'status',
        elements: ['Rascunho', 'Publicado', 'Arquivado'],
        required: true,
      },
      { type: 'boolean', key: 'pinned', required: false, default: false },
      { type: 'datetime', key: 'publishedAt', required: false },
      { type: 'datetime', key: 'expiresAt', required: false },
      { type: 'string', key: 'authorId', size: 36, required: false },
      { type: 'string', key: 'authorName', size: 128, required: false },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_circulars_tenant_status_published', type: 'key', attributes: ['tenantId', 'status', 'publishedAt'], orders: ['ASC', 'ASC', 'DESC'] },
      { key: 'ix_circulars_tenant_category', type: 'key', attributes: ['tenantId', 'category'], orders: ['ASC', 'ASC'] },
      { key: 'ix_circulars_tenant_pinned', type: 'key', attributes: ['tenantId', 'pinned'], orders: ['ASC', 'ASC'] },
    ],
  },
];

// ── Passos ───────────────────────────────────────────────────────────────────
async function ensureDatabase() {
  console.log('\n▸ Base de dados');

  // O plano free permite apenas 1 base de dados. Reutiliza a existente em vez
  // de tentar criar outra (o Appwrite devolve 403 quando o limite é atingido).
  try {
    const database = await api(`/databases/${DB_ID}`);
    console.log(`  = database ${DB_ID} (já existe: ${database.name})`);
    return;
  } catch (error) {
    if (error.status !== 404) throw error;
  }

  await createOrIgnore(
    () => api('/databases', { method: 'POST', body: JSON.stringify({ databaseId: DB_ID, name: DB_NAME }) }),
    `database ${DB_ID}`
  );
}

async function ensureCollection(collection) {
  await createOrIgnore(
    () =>
      api(`/databases/${DB_ID}/collections`, {
        method: 'POST',
        body: JSON.stringify({
          collectionId: collection.id,
          name: collection.name,
          permissions: ['create("users")'],
          documentSecurity: true,
        }),
      }),
    `collection ${collection.id}`
  );
}

async function ensureAttribute(collectionId, attribute) {
  const { type, key, ...rest } = attribute;
  await createOrIgnore(
    () =>
      api(`/databases/${DB_ID}/collections/${collectionId}/attributes/${type}`, {
        method: 'POST',
        body: JSON.stringify({ key, ...rest }),
      }),
    `  attribute ${collectionId}.${key} (${type})`
  );
  await sleep(120);
}

async function waitForAttributes(collectionId) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const { attributes } = await api(`/databases/${DB_ID}/collections/${collectionId}/attributes`);
    const pending = attributes.filter((a) => a.status === 'processing' || a.status === 'stuck');
    const failed = attributes.filter((a) => a.status === 'failed');

    if (failed.length > 0) {
      throw new Error(
        `Atributos falharam em ${collectionId}: ${failed.map((a) => `${a.key} (${a.error})`).join(', ')}`
      );
    }
    if (pending.length === 0) return;
    await sleep(500);
  }
  throw new Error(`Timeout à espera dos atributos de ${collectionId}`);
}

async function ensureEnumElements(collectionId, attribute) {
  if (attribute.type !== 'enum') return;
  const { attributes } = await api(`/databases/${DB_ID}/collections/${collectionId}/attributes`);
  const current = attributes.find((item) => item.key === attribute.key);
  if (!current) return;

  const existing = Array.isArray(current.elements) ? current.elements : [];
  const missing = attribute.elements.filter((element) => !existing.includes(element));
  if (missing.length === 0) return;

  await api(`/databases/${DB_ID}/collections/${collectionId}/attributes/enum/${attribute.key}`, {
    method: 'PATCH',
    body: JSON.stringify({
      elements: [...existing, ...missing],
      required: attribute.required,
      // O Appwrite 2.8+ exige `default` no PATCH de enums (null = sem default).
      default: current.default ?? null,
    }),
  });
  console.log(`  ↻ attribute ${collectionId}.${attribute.key} (novos valores: ${missing.join(', ')})`);
  await sleep(120);
}

async function ensureIndex(collectionId, index) {
  await createOrIgnore(
    () =>
      api(`/databases/${DB_ID}/collections/${collectionId}/indexes`, {
        method: 'POST',
        body: JSON.stringify(index),
      }),
    `  index ${collectionId}.${index.key}`
  );
}

async function ensureMediaBucket() {
  console.log('\n▸ Bucket de imagens');

  const mediaPermissions = [
    'read("any")',
    // As empresas novas não pertencem à equipa do piloto: o upload tem de
    // estar aberto a qualquer conta autenticada.
    'create("users")',
    `update("team:${TEAM_ID}")`,
    `delete("team:${TEAM_ID}")`,
  ];

  const settings = {
    name: 'Media (logótipos e fotos)',
    permissions: mediaPermissions,
    fileSecurity: false,
    enabled: true,
    maximumFileSize: 5 * 1024 * 1024,
    allowedFileExtensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'],
    compression: 'none',
    encryption: false,
    antivirus: false,
  };

  // PUT primeiro: o bucket pode já existir e criar consome quota do plano.
  // (A API de Storage usa PUT para atualizar buckets, não PATCH.)
  try {
    await api(`/storage/buckets/${MEDIA_BUCKET_ID}`, {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
    console.log('  ↻ bucket atualizado');
    return;
  } catch (error) {
    if (error.status !== 404) {
      console.warn(`  ⚠ não foi possível atualizar o bucket: ${error?.message ?? error}`);
      if (error.status === 403) return;
      throw error;
    }
  }

  await createOrIgnore(
    () =>
      api('/storage/buckets', {
        method: 'POST',
        body: JSON.stringify({ bucketId: MEDIA_BUCKET_ID, ...settings }),
      }),
    `bucket ${MEDIA_BUCKET_ID}`
  );
}

async function ensureTeam() {
  console.log('\n▸ Equipa (tenant)');
  await createOrIgnore(
    () => api('/teams', { method: 'POST', body: JSON.stringify({ teamId: TEAM_ID, name: TEAM_NAME }) }),
    `team ${TEAM_ID}`
  );
}

async function upsertDocument(collectionId, documentId, data, permissions) {
  const base = `/databases/${DB_ID}/collections/${collectionId}/documents`;

  try {
    return await api(`${base}/${documentId}`, {
      method: 'PUT',
      body: JSON.stringify({ data, permissions }),
    });
  } catch (error) {
    if (error.status !== 404 && error.status !== 405) throw error;
  }

  try {
    return await api(base, {
      method: 'POST',
      body: JSON.stringify({ documentId, data, permissions }),
    });
  } catch (error) {
    if (error.status !== 409) throw error;
    return api(`${base}/${documentId}`, {
      method: 'PATCH',
      body: JSON.stringify({ data, permissions }),
    });
  }
}

const tenantPermissions = [
  `read("team:${TEAM_ID}")`,
  `update("team:${TEAM_ID}")`,
  `delete("team:${TEAM_ID}")`,
];

const SEED_EMPLOYEES = [
  { id: 'emp-1', name: 'João Silva', email: 'joao.silva@empresa.com', phone: '+244 923 111 222', location: 'Luanda, Angola', department: 'Engenharia', role: 'Engenheiro de Software', salary: 480000, status: 'Ativo', joinDate: '2023-01-15', contract: 'Efetivo', notes: '' },
  { id: 'emp-2', name: 'Maria Santos', email: 'maria.santos@empresa.com', phone: '+244 923 333 444', location: 'Luanda, Angola', department: 'Marketing', role: 'Gerente de Marketing', salary: 650000, status: 'Ativo', joinDate: '2022-11-20', contract: 'Efetivo', notes: '' },
  { id: 'emp-3', name: 'Roberto Oliveira', email: 'roberto.oliveira@empresa.com', phone: '', location: 'Benguela, Angola', department: 'Vendas', role: 'Representante de Vendas', salary: 320000, status: 'Ativo', joinDate: '2023-03-10', contract: 'Contrato', notes: '' },
  { id: 'emp-4', name: 'Aline Costa', email: 'aline.costa@empresa.com', phone: '+244 923 555 666', location: 'Luanda, Angola', department: 'RH', role: 'Especialista de RH', salary: 410000, status: 'Ativo', joinDate: '2022-08-05', contract: 'Efetivo', notes: '' },
  { id: 'emp-5', name: 'Carlos Souza', email: 'carlos.souza@empresa.com', phone: '', location: 'Luanda, Angola', department: 'Design', role: 'Designer de UI', salary: 390000, status: 'Inativo', joinDate: '2023-05-22', contract: 'Contrato', notes: '' },
  { id: 'emp-6', name: 'Diana Lima', email: 'diana.lima@empresa.com', phone: '+244 923 777 888', location: 'Huambo, Angola', department: 'Engenharia', role: 'Engenheira DevOps', salary: 720000, status: 'Ativo', joinDate: '2023-02-14', contract: 'Estágio', notes: '' },
];

const SEED_PAYROLL = [
  { id: 'pay-1', employeeId: 'emp-1', employee: 'João Silva', role: 'Engenheiro de Software', department: 'Engenharia', salary: 480000, allowances: 50000, deductions: 38400, status: 'Pago', notes: '' },
  { id: 'pay-2', employeeId: 'emp-2', employee: 'Maria Santos', role: 'Gerente de Marketing', department: 'Marketing', salary: 650000, allowances: 60000, deductions: 52000, status: 'Pago', notes: '' },
  { id: 'pay-3', employeeId: 'emp-3', employee: 'Roberto Oliveira', role: 'Representante de Vendas', department: 'Vendas', salary: 320000, allowances: 25000, deductions: 25600, status: 'Processado', notes: '' },
  { id: 'pay-4', employeeId: 'emp-4', employee: 'Aline Costa', role: 'Especialista de RH', department: 'RH', salary: 410000, allowances: 30000, deductions: 32800, status: 'Pago', notes: '' },
  { id: 'pay-5', employeeId: 'emp-5', employee: 'Carlos Souza', role: 'Designer de UI', department: 'Design', salary: 390000, allowances: 0, deductions: 31200, status: 'Pendente', notes: 'Aguarda validação do departamento.' },
  { id: 'pay-6', employeeId: 'emp-6', employee: 'Diana Lima', role: 'Engenheira DevOps', department: 'Engenharia', salary: 720000, allowances: 70000, deductions: 57600, status: 'Processado', notes: '' },
];

async function seed() {
  console.log('\n▸ Dados iniciais');
  const now = new Date().toISOString();
  const period = now.slice(0, 7);

  await upsertDocument(
    'tenants',
    TENANT_DOC_ID,
    { name: 'Kima RH (Demo)', slug: 'kima-demo', teamId: TEAM_ID, status: 'Ativo', logoUrl: '', version: 1, clientUpdatedAt: now, originDevice: 'setup' },
    tenantPermissions
  );
  console.log('  ✓ tenant kima-demo');

  await upsertDocument(
    'attendance_settings',
    TEAM_ID,
    {
      tenantId: TEAM_ID,
      method: 'QR Code',
      qrValiditySeconds: 60,
      autoDeductions: true,
      version: 1,
      clientUpdatedAt: now,
      originDevice: 'setup',
    },
    tenantPermissions
  );
  console.log('  ✓ attendance settings');

  for (const employee of SEED_EMPLOYEES) {
    const { id, joinDate, ...rest } = employee;
    await upsertDocument(
      'employees',
      id,
      { ...rest, tenantId: TEAM_ID, joinDate: `${joinDate}T00:00:00.000Z`, version: 1, clientUpdatedAt: now, originDevice: 'setup' },
      tenantPermissions
    );
    console.log(`  ✓ employee ${id}`);
  }

  for (const entry of SEED_PAYROLL) {
    const { id, ...rest } = entry;
    await upsertDocument(
      'payroll_entries',
      id,
      { ...rest, tenantId: TEAM_ID, period, version: 1, clientUpdatedAt: now, originDevice: 'setup' },
      tenantPermissions
    );
    console.log(`  ✓ payroll ${id}`);
  }
}

/**
 * Contas criadas antes da migração: associa a conta do piloto à equipa e grava
 * `prefs.tenantId`. Opcional — só corre com `OWNER_EMAIL` definido no .env.
 */
async function ensurePilotAccount() {
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  console.log('\n▸ Conta do piloto');

  if (!email) {
    console.log('  (defina OWNER_EMAIL no .env para associar automaticamente)');
    return;
  }

  // `/users?search=` pode expirar em bases grandes; pagina e compara o e-mail.
  let user = null;
  for (let offset = 0; offset < 1000 && !user; offset += 100) {
    const page = await api(`/users?limit=100&offset=${offset}`);
    const users = page.users ?? [];
    user = users.find((item) => String(item.email || '').toLowerCase() === email) ?? null;
    if (users.length < 100) break;
  }

  if (!user) {
    console.log(`  ⚠ nenhuma conta com ${email} neste projeto`);
    return;
  }

  await createOrIgnore(
    () =>
      api(`/teams/${TEAM_ID}/memberships`, {
        method: 'POST',
        body: JSON.stringify({ roles: ['owner'], email: user.email, userId: user.$id }),
      }),
    `membership ${email}`
  );

  await api(`/users/${user.$id}/prefs`, {
    method: 'PATCH',
    body: JSON.stringify({ prefs: { ...(user.prefs ?? {}), tenantId: TEAM_ID } }),
  });
  console.log(`  ✓ ${email} associada ao tenant ${TEAM_ID}`);
}

async function main() {
  console.log(`Appwrite: ${ENDPOINT} · projeto ${PROJECT}`);

  await ensureDatabase();

  console.log('\n▸ Coleções');
  for (const collection of COLLECTIONS) {
    await ensureCollection(collection);
  }

  console.log('\n▸ Atributos');
  for (const collection of COLLECTIONS) {
    console.log(` ${collection.id}`);
    for (const attribute of collection.attributes) {
      await ensureAttribute(collection.id, attribute);
    }
  }

  console.log('\n▸ A aguardar processamento dos atributos…');
  for (const collection of COLLECTIONS) {
    await waitForAttributes(collection.id);
    console.log(`  ✓ ${collection.id}`);
  }

  console.log('\n▸ Migração de valores enumerados');
  for (const collection of COLLECTIONS) {
    for (const attribute of collection.attributes) {
      await ensureEnumElements(collection.id, attribute);
    }
  }

  console.log('\n▸ Índices');
  for (const collection of COLLECTIONS) {
    for (const index of collection.indexes ?? []) {
      await ensureIndex(collection.id, index);
    }
  }

  // A equipa primeiro: as permissões do bucket referenciam-na.
  await ensureTeam();

  // O bucket de imagens pode falhar por limite do plano (403) sem impedir o
  // resto da configuração — as coleções e o seed continuam a correr.
  try {
    await ensureMediaBucket();
  } catch (error) {
    console.warn(
      `  ⚠ bucket ${MEDIA_BUCKET_ID} não foi criado (limite do plano ou permissões): ${error?.message ?? error}`
    );
    console.warn('    As imagens (logótipos/fotos) podem não funcionar até resolver o limite de buckets.');
  }

  await seed();
  await ensurePilotAccount();

  console.log('\n✅ Base de dados pronta.');
  console.log(`   databaseId : ${DB_ID}`);
  console.log(`   tenantId   : ${TEAM_ID}`);
  console.log(`   bucket     : ${MEDIA_BUCKET_ID}`);
  console.log(`   .env       : VITE_DEFAULT_TENANT_ID=${TEAM_ID}`);
}

main().catch((error) => {
  console.error('\n❌ Falhou:', error.message);
  if (error.body) console.error(JSON.stringify(error.body, null, 2));

  if (error.status === 401 && String(error.message).includes('missing scopes')) {
    console.error(`
A API key não tem os scopes necessários. No Appwrite Console:
  Project → Overview → API keys → (a chave usada) → Scopes
Ativa, no mínimo:
  databases.read, databases.write
  collections.read, collections.write
  attributes.read, attributes.write
  indexes.read, indexes.write
  documents.read, documents.write
  buckets.read, buckets.write
  files.read, files.write
  users.read, users.write
  teams.read, teams.write
Depois volta a correr: npm run db:setup
`);
  }

  process.exit(1);
});
