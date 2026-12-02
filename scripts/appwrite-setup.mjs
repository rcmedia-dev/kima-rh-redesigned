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
const TEAM_ID = 'kima-demo';
const TENANT_DOC_ID = 'tenant-kima-demo';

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
      ...SYNC_ATTRS,
    ],
    indexes: [{ key: 'ix_tenants_slug', type: 'unique', attributes: ['slug'], orders: ['ASC'] }],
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
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_employees_tenant_updated', type: 'key', attributes: ['tenantId', 'clientUpdatedAt'], orders: ['ASC', 'ASC'] },
      { key: 'ix_employees_tenant_email', type: 'key', attributes: ['tenantId', 'email'], orders: ['ASC', 'ASC'] },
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
      {
        type: 'enum',
        key: 'status',
        elements: ['Pendente', 'Processado', 'Pago'],
        required: true,
      },
      { type: 'string', key: 'period', size: 7, required: false },
      { type: 'string', key: 'paidAt', size: 32, required: false },
      { type: 'string', key: 'notes', size: 2048, required: false },
      ...SYNC_ATTRS,
    ],
    indexes: [
      { key: 'ix_payroll_tenant_updated', type: 'key', attributes: ['tenantId', 'clientUpdatedAt'], orders: ['ASC', 'ASC'] },
      { key: 'ix_payroll_employee', type: 'key', attributes: ['employeeId'], orders: ['ASC'] },
      { key: 'ix_payroll_period', type: 'key', attributes: ['tenantId', 'employeeId', 'period'], orders: ['ASC', 'ASC', 'ASC'] },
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

async function ensureTeam() {
  console.log('\n▸ Equipa (tenant)');
  await createOrIgnore(
    () => api('/teams', { method: 'POST', body: JSON.stringify({ teamId: TEAM_ID, name: 'Kima RH (Demo)' }) }),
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
    { name: 'Kima RH (Demo)', slug: 'kima-demo', teamId: TEAM_ID, status: 'Ativo', version: 1, clientUpdatedAt: now, originDevice: 'setup' },
    tenantPermissions
  );
  console.log('  ✓ tenant kima-demo');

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

  console.log('\n▸ Índices');
  for (const collection of COLLECTIONS) {
    for (const index of collection.indexes ?? []) {
      await ensureIndex(collection.id, index);
    }
  }

  await ensureTeam();
  await seed();

  console.log('\n✅ Base de dados pronta.');
  console.log(`   databaseId : ${DB_ID}`);
  console.log(`   tenantId   : ${TEAM_ID}`);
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
Depois volta a correr: npm run db:setup
`);
  }

  process.exit(1);
});
