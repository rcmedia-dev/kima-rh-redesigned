import { toast } from 'sonner';
import {useMemo, useRef, useState} from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useListShortcuts } from '../lib/useListShortcuts';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Briefcase,
  Building2,
  CalendarDays,
  Camera,
  Check,
  Download,
  FileText,
  GraduationCap,
  History,
  FileUp,
  Mail,
  MapPin,
  Clock,
  Pencil,
  Phone,
  Plus,
  ScanText,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UserRound,
  Users,
  UserX,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  CONTRACT_TYPES,
  DOCUMENT_TYPES,
  EDUCATION_LEVELS,
  GENDERS,
  MARITAL_STATUSES,
  PROFESSIONAL_SITUATIONS,
  PROVINCES,
  payrollNet,
} from '../mockData';
import { CURRENT_PERIOD } from '../mockData';
import type { Employee, PayrollEntry, PayrollStatus } from '../mockData';
import { exportExcel } from '../lib/excel';
import { MediaError, deleteImage, isOwnedMedia, mediaSrc, saveImage } from '../lib/media';
import { formatDateHuman, formatDateRange, formatDateShort, formatTenure } from '../lib/dates';
import type { BiExtractionResult } from '../lib/employees/ocrFields';
import { formatMoney, maskMoneyInput, parseMoney } from '../lib/money';
import { cn } from '../lib/utils';
import { useHr } from '../store/hr';
import type { EmployeeDraft } from '../store/hr';
import { EmployeeInviteDialog } from './EmployeeInviteDialog';
import { EmployeeImportDialog } from './EmployeeImportDialog';
import { EmployeeCreateChoice } from './EmployeeCreateChoice';
import { EmployeeOcrScreen } from './EmployeeOcrScreen';
import { DsBulkBar, DsBulkConfirmDialog, useTableSelection } from './tableBulk';
import {
  DsAutocomplete,
  DsAvatar,
  DsBadge,
  DsButton,
  DsCard,
  DsCardBody,
  DsCardDescription,
  DsCardFooter,
  DsCardHeader,
  DsCardTitle,
  DsCheckbox,
  DsDialog,
  DsField,
  DsInput,
  DsPageHeader,
  DsSelect,
  DsStatCard,
  DsTextarea,
} from './ds';
import './employees-redesign.css';

interface FormValues {
  name: string;
  email: string;
  phone: string;
  nif: string;
  niss: string;
  birthDate: string;
  gender: Employee['gender'] | '';
  maritalStatus: Employee['maritalStatus'] | '';
  nationality: string;
  birthPlace: string;
  documentType: Employee['documentType'] | '';
  documentNumber: string;
  documentIssuedAt: string;
  documentExpiresAt: string;
  address: string;
  educationLevel: Employee['educationLevel'] | '';
  department: string;
  role: string;
  professionalCategory: string;
  workCenter: string;
  professionalSituation: Employee['professionalSituation'] | '';
  joinDate: string;
  contract: Employee['contract'];
  contractEndDate: string;
  dailyHours: string;
  weeklyHours: string;
  salary: string;
  bonus: string;
  extraAllowances: { id: string; label: string; amount: string }[];
  emergencyContactRelation: string;
  emergencyContactPhone: string;
  iban: string;
  notes: string;
  photoUrl: string;
  active: boolean;
}

type FormErrors = Partial<Record<keyof FormValues, string>>;

const toFormValues = (employee: Employee | null): FormValues => ({
  name: employee?.name ?? '',
  email: employee?.email ?? '',
  phone: employee?.phone ?? '',
  nif: employee?.nif ?? '',
  niss: employee?.niss ?? '',
  birthDate: employee?.birthDate ?? '',
  gender: employee?.gender ?? '',
  maritalStatus: employee?.maritalStatus ?? '',
  nationality: employee?.nationality ?? 'Angolana',
  birthPlace: employee?.birthPlace ?? '',
  documentType: employee?.documentType ?? 'Bilhete de Identidade',
  documentNumber: employee?.documentNumber ?? '',
  documentIssuedAt: employee?.documentIssuedAt ?? '',
  documentExpiresAt: employee?.documentExpiresAt ?? '',
  address: employee?.address ?? '',
  educationLevel: employee?.educationLevel ?? '',
  department: employee?.department ?? '',
  role: employee?.role ?? '',
  professionalCategory: employee?.professionalCategory ?? '',
  workCenter: employee?.workCenter ?? '',
  professionalSituation: employee?.professionalSituation ?? 'Ativo',
  joinDate: employee?.joinDate ?? new Date().toISOString().slice(0, 10),
  contract: employee?.contract ?? 'Efetivo',
  contractEndDate: employee?.contractEndDate ?? '',
  dailyHours: employee?.dailyHours !== undefined ? String(employee.dailyHours) : '8',
  weeklyHours: employee?.weeklyHours !== undefined ? String(employee.weeklyHours) : '40',
  salary: employee ? formatMoney(employee.salary) : '',
  bonus: employee?.bonus ? formatMoney(employee.bonus) : '',
  extraAllowances: [
    ...(employee?.allowance && employee.allowance > 0
      ? [{ id: crypto.randomUUID(), label: 'Subsídio', amount: formatMoney(employee.allowance) }]
      : []),
    ...(employee?.extraAllowances ?? []).map((item) => ({
      id: item.id,
      label: item.label,
      amount: item.amount ? formatMoney(item.amount) : '',
    })),
  ],
  emergencyContactRelation: employee?.emergencyContactRelation ?? '',
  emergencyContactPhone: employee?.emergencyContactPhone ?? '',
  iban: employee?.iban ?? '',
  notes: employee?.notes ?? '',
  photoUrl: employee?.photoUrl ?? '',
  active: employee ? employee.status === 'Ativo' : true,
});

// Constrói as opções do select a partir dos registos existentes,
// garante a opção "Por definir" e preserva o valor atual ao editar.
const buildSelectOptions = (registered: string[], current: string) => {
  const names = new Set(registered.filter(Boolean));
  names.add('Por definir');
  if (current.trim() && !names.has(current)) names.add(current);
  return Array.from(names).map((name) => ({ value: name, label: name }));
};

const NATIONALITY_SUGGESTIONS = [
  'Angolana',
  'Portuguesa',
  'Brasileira',
  'Cabo-verdiana',
  'Guineense',
  'São-tomense',
  'Moçambicana',
  'Congolesa (RDC)',
  'Congolesa (Brazzaville)',
  'Namibiana',
  'Zambiana',
  'Sul-africana',
  'Chinesa',
  'Indiana',
  'Libanesa',
  'Cubana',
  'Espanhola',
  'Francesa',
  'Italiana',
  'Nigeriana',
  'Camaronesa',
  'Senegalesa',
  'Marfinense',
  'Filipina',
];

const PROFESSIONAL_CATEGORY_SUGGESTIONS = [
  'Diretor',
  'Chefe de Departamento',
  'Coordenador',
  'Especialista',
  'Técnico Superior',
  'Técnico Médio',
  'Assistente Técnico',
  'Assistente Operacional',
  'Auxiliar Administrativo',
  'Contabilista',
  'Engenheiro',
  'Advogado',
  'Motorista',
  'Operário',
  'Estagiário',
];

const WORK_CENTER_SUGGESTIONS = [
  'Sede - Luanda',
  'Delegação - Benguela',
  'Delegação - Huambo',
  'Delegação - Lubango',
  'Unidade - Cabinda',
  'Armazém - Viana',
  'Obra - Talatona',
];

const RELATION_SUGGESTIONS = [
  'Cônjuge',
  'Mãe',
  'Pai',
  'Filho',
  'Filha',
  'Irmão',
  'Irmã',
  'Avô',
  'Avó',
  'Tio',
  'Tia',
  'Primo',
  'Prima',
  'Sobrinho',
  'Sobrinha',
  'Amigo',
  'Amiga',
  'Tutor',
];

type OcrPrefill = {
  values: Partial<FormValues>;
  confidence: Partial<Record<keyof FormValues, number>>;
};

const prefillFromBiResult = (result: BiExtractionResult): OcrPrefill => {
  const values: Partial<FormValues> = {};
  const confidence: Partial<Record<keyof FormValues, number>> = {};
  const { fields } = result;

  const set = <K extends keyof FormValues>(
    key: K,
    field: { value: string; confidence: number } | undefined
  ) => {
    if (!field || !field.value.trim()) return;
    values[key] = field.value as FormValues[K];
    confidence[key] = field.confidence;
  };

  set('name', fields.name);
  set('birthDate', fields.birthDate);
  set('gender', fields.gender);
  set('maritalStatus', fields.maritalStatus);
  set('nationality', fields.nationality);
  set('birthPlace', fields.birthPlace);
  set('documentType', fields.documentType);
  set('documentNumber', fields.documentNumber);
  set('documentIssuedAt', fields.documentIssuedAt);
  set('documentExpiresAt', fields.documentExpiresAt);
  set('address', fields.address);
  set('nif', fields.nif);

  return { values, confidence };
};

const employeeToDraft = (employee: Employee): EmployeeDraft => {
  const draft: EmployeeDraft = { ...employee };
  delete (draft as Partial<Employee>).id;
  delete (draft as Partial<Employee>).employeeNumber;
  return draft;
};

const PAYROLL_TONE: Record<PayrollStatus, 'success' | 'warning' | 'info' | 'neutral' | 'brand'> = {
  Pago: 'success',
  Aprovado: 'brand',
  Rascunho: 'warning',
};

const AV_TONES = ['t-indigo', 't-mint', 't-amber', 't-brand', 't-info'] as const;

const hashTone = (value: string, tones: readonly string[]) => {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return tones[hash % tones.length];
};

const DEPT_TONES: Record<string, string> = {
  Engenharia: 'd-brand',
  Vendas: 'd-amber',
  Design: 'd-mint',
  RH: 'd-indigo',
  Marketing: 'd-mint',
  Financeiro: 'd-mint',
};

const DEPT_BARS: Record<string, string> = {
  Engenharia: '',
  Vendas: 'b-vnd',
  Design: 'b-dsg',
  RH: 'b-rh',
  Marketing: 'b-mkt',
  Financeiro: 'b-mkt',
};

const DEPT_COLORS: Record<string, string> = {
  Engenharia: '#c4b5fd',
  Marketing: '#fbbf24',
  Vendas: '#7dd3fc',
  RH: '#4ade80',
  Design: '#f9a8d4',
};
const FALLBACK_COLORS = ['#a78bfa', '#fb923c', '#34d399', '#60a5fa', '#f472b6'];

const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

function EmpAvatar({ name, src, className = '' }: { name: string; src?: string; className?: string }) {
  if (src) {
    return <img className={`av av-img ${className}`.trim()} src={src} alt="" />;
  }
  return (
    <span className={`av ${hashTone(name || 'x', AV_TONES)} ${className}`.trim()} aria-hidden="true">
      {initials(name) || '＋'}
    </span>
  );
}

interface EmployeeFormProps {
  employee: Employee | null;
  initialValues?: Partial<FormValues>;
  ocrConfidence?: Partial<Record<keyof FormValues, number>>;
  onSubmit: (values: FormValues) => void;
  onCancel: () => void;
}

function EmployeeForm({
  employee,
  initialValues,
  ocrConfidence,
  onSubmit,
  onCancel,
}: EmployeeFormProps) {
  const { departments, roles, employees } = useHr();
  const [values, setValues] = useState<FormValues>(() => ({
    ...toFormValues(employee),
    ...(initialValues ?? {}),
  }));
  const [errors, setErrors] = useState<FormErrors>({});
  const photoInputRef = useRef<HTMLInputElement>(null);

  const ocrBadge = (key: keyof FormValues) => {
    const score = ocrConfidence?.[key];
    if (score === undefined) return undefined;
    return (
      <DsBadge tone={score >= 0.8 ? 'success' : score >= 0.55 ? 'warning' : 'neutral'}>
        OCR {Math.round(score * 100)}%
      </DsBadge>
    );
  };

  const birthPlaceOptions = useMemo(() => [...PROVINCES], []);
  const categoryOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...PROFESSIONAL_CATEGORY_SUGGESTIONS,
          ...employees
            .map((item) => item.professionalCategory)
            .filter((value): value is string => Boolean(value && value.trim())),
        ])
      ),
    [employees]
  );
  const workCenterOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...WORK_CENTER_SUGGESTIONS,
          ...employees
            .map((item) => item.workCenter)
            .filter((value): value is string => Boolean(value && value.trim())),
        ])
      ),
    [employees]
  );

  const update = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const photoSrc = mediaSrc(values.photoUrl);

  const handlePhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const reference = await saveImage(file, { folder: 'employees', maxSize: 320, format: 'jpeg' });
      // A foto anterior do rascunho deixa de ser usada.
      if (isOwnedMedia(values.photoUrl) && values.photoUrl !== employee?.photoUrl) {
        void deleteImage(values.photoUrl);
      }
      update('photoUrl', reference);
    } catch (error) {
      toast(error instanceof MediaError ? error.message : 'Não foi possível carregar a foto.');
    }
  };

  const handlePhotoRemove = () => {
    if (isOwnedMedia(values.photoUrl) && values.photoUrl !== employee?.photoUrl) {
      void deleteImage(values.photoUrl);
    }
    update('photoUrl', '');
  };

  const handleCancel = () => {
    if (isOwnedMedia(values.photoUrl) && values.photoUrl !== employee?.photoUrl) {
      void deleteImage(values.photoUrl);
    }
    onCancel();
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    const today = new Date().toISOString().slice(0, 10);
    const phoneDigits = (value: string) => value.replace(/\D/g, '');
    const isValidAngolanPhone = (value: string) => {
      const digits = phoneDigits(value);
      const national = digits.startsWith('244') && digits.length === 12 ? digits.slice(3) : digits;
      return /^9\d{8}$/.test(national);
    };

    if (values.name.trim().length < 3) next.name = 'Indique o nome completo.';
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim());
    const phoneValid = isValidAngolanPhone(values.phone);
    if (!emailValid && !phoneValid) {
      next.email = 'Indique um e-mail válido ou um telefone angolano válido.';
      next.phone = 'Indique um e-mail válido ou um telefone angolano válido.';
    } else {
      if (values.email.trim() && !emailValid) next.email = 'Indique um e-mail válido.';
      if (values.phone.trim() && !phoneValid) {
        next.phone = 'Indique um telefone angolano válido (9 dígitos, ex.: 923 000 111).';
      }
    }
    if (!values.birthDate) next.birthDate = 'Indique a data de nascimento.';
    else if (values.birthDate > today) next.birthDate = 'A data de nascimento não pode ser futura.';
    if (!values.gender) next.gender = 'Selecione o género.';
    if (!values.maritalStatus) next.maritalStatus = 'Selecione o estado civil.';
    if (!values.nationality.trim()) next.nationality = 'Indique a nacionalidade.';
    if (!values.nif.trim()) next.nif = 'Indique o NIF.';
    else if (!/^[A-Z0-9]{9,14}$/.test(values.nif.trim().toUpperCase())) {
      next.nif = 'Indique o NIF (BI: 9 dígitos + sigla da província + 3 dígitos, ex.: 001234567LA012).';
    }
    if (!values.niss.trim()) next.niss = 'Indique o NISS (INSS).';
    else if (!/^\d{9,11}$/.test(values.niss.trim())) {
      next.niss = 'O NISS deve ter 9 a 11 dígitos.';
    }
    if (!values.documentType) next.documentType = 'Selecione o tipo de documento.';
    if (!values.documentNumber.trim()) next.documentNumber = 'Indique o número do documento.';
    if (!values.documentIssuedAt) next.documentIssuedAt = 'Indique a data de emissão.';
    if (!values.documentExpiresAt) next.documentExpiresAt = 'Indique a validade do documento.';
    else if (values.documentIssuedAt && values.documentExpiresAt <= values.documentIssuedAt) {
      next.documentExpiresAt = 'A validade deve ser posterior à emissão.';
    }
    if (!values.address.trim()) next.address = 'Indique a morada completa.';
    if (!values.educationLevel) next.educationLevel = 'Selecione o nível académico.';
    if (!values.department) next.department = 'Selecione um departamento.';
    if (!values.role.trim()) next.role = 'Selecione o cargo.';
    if (!values.professionalCategory.trim()) {
      next.professionalCategory = 'Indique a categoria profissional.';
    }
    if (!values.workCenter.trim()) next.workCenter = 'Indique o centro de trabalho.';
    if (!values.professionalSituation) {
      next.professionalSituation = 'Selecione a situação profissional.';
    }
    if (!values.joinDate) next.joinDate = 'Indique a data de admissão.';
    const dailyHours = Number(values.dailyHours.replace(',', '.'));
    if (!Number.isFinite(dailyHours) || dailyHours <= 0 || dailyHours > 24) {
      next.dailyHours = 'Indique entre 1 e 24 horas diárias.';
    }
    const weeklyHours = Number(values.weeklyHours.replace(',', '.'));
    if (!Number.isFinite(weeklyHours) || weeklyHours <= 0 || weeklyHours > 168) {
      next.weeklyHours = 'Indique entre 1 e 168 horas semanais.';
    }
    if (parseMoney(values.salary) <= 0) next.salary = 'Indique o salário base mensal.';
    if (parseMoney(values.bonus) < 0) next.bonus = 'Indique um bónus válido (0 ou mais).';
    values.extraAllowances.forEach((item, index) => {
      if (item.label.trim() && parseMoney(item.amount) <= 0) {
        next[`extra-${index}` as keyof FormValues] = 'Indique o valor (maior que 0).';
      }
      if (item.amount.trim() && !item.label.trim()) {
        next[`extra-${index}` as keyof FormValues] = 'Indique o nome (ex.: Transporte).';
      }
    });
    if (
      values.emergencyContactPhone.trim() &&
      !/^\d{9,15}$/.test(phoneDigits(values.emergencyContactPhone))
    ) {
      next.emergencyContactPhone = 'Indique um telefone com 9 a 15 dígitos.';
    }
    if (values.iban.trim() && values.iban.trim().length < 15) {
      next.iban = 'Indique um IBAN válido.';
    }

    return next;
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0];
      document.getElementById(`employee-${firstKey}`)?.focus();
      return;
    }

    onSubmit(values);
  };

  const salary =
    parseMoney(values.salary) +
    parseMoney(values.bonus) +
    values.extraAllowances.reduce((sum, item) => sum + parseMoney(item.amount), 0);

  const todayLabel = (() => {
    const now = new Date();
    const label = `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]}`;
    return label.charAt(0).toUpperCase() + label.slice(1);
  })();

  const phoneDigits = values.phone.replace(/\D/g, '');
  const nationalPhone =
    phoneDigits.startsWith('244') && phoneDigits.length === 12 ? phoneDigits.slice(3) : phoneDigits;
  const phoneValid = /^9\d{8}$/.test(nationalPhone);
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim());
  const has = (value: string) => value.trim().length > 0;
  const hoursOk = (value: string, max: number) => {
    const parsed = Number(value.replace(',', '.'));
    return Number.isFinite(parsed) && parsed > 0 && parsed <= max;
  };

  const salaryNumber = parseMoney(values.salary);
  const bonusNumber = parseMoney(values.bonus);
  const allowancesTotal = values.extraAllowances.reduce((sum, item) => sum + parseMoney(item.amount), 0);

  const requiredItems: {
    section: 'pessoal' | 'documentos' | 'morada' | 'habilitacoes' | 'profissional' | 'remuneracao';
    label: string;
    ok: boolean;
  }[] = [
    { section: 'pessoal', label: 'nome completo', ok: values.name.trim().length >= 3 },
    { section: 'pessoal', label: 'data de nascimento', ok: Boolean(values.birthDate) },
    { section: 'pessoal', label: 'género', ok: Boolean(values.gender) },
    { section: 'pessoal', label: 'estado civil', ok: Boolean(values.maritalStatus) },
    { section: 'pessoal', label: 'nacionalidade', ok: has(values.nationality) },
    { section: 'pessoal', label: 'e-mail ou telefone', ok: emailValid || phoneValid },
    { section: 'documentos', label: 'NIF', ok: has(values.nif) },
    { section: 'documentos', label: 'NISS', ok: has(values.niss) },
    { section: 'documentos', label: 'tipo de documento', ok: Boolean(values.documentType) },
    { section: 'documentos', label: 'número do documento', ok: has(values.documentNumber) },
    { section: 'documentos', label: 'data de emissão', ok: has(values.documentIssuedAt) },
    { section: 'documentos', label: 'validade do documento', ok: has(values.documentExpiresAt) },
    { section: 'morada', label: 'morada completa', ok: has(values.address) },
    { section: 'habilitacoes', label: 'nível académico', ok: Boolean(values.educationLevel) },
    { section: 'profissional', label: 'departamento', ok: has(values.department) },
    { section: 'profissional', label: 'cargo', ok: has(values.role) },
    { section: 'profissional', label: 'categoria profissional', ok: has(values.professionalCategory) },
    { section: 'profissional', label: 'centro de trabalho', ok: has(values.workCenter) },
    { section: 'profissional', label: 'situação profissional', ok: Boolean(values.professionalSituation) },
    { section: 'profissional', label: 'data de admissão', ok: has(values.joinDate) },
    { section: 'profissional', label: 'horas diárias', ok: hoursOk(values.dailyHours, 24) },
    { section: 'profissional', label: 'horas semanais', ok: hoursOk(values.weeklyHours, 168) },
    { section: 'remuneracao', label: 'salário base', ok: salaryNumber > 0 },
  ];

  const missing = requiredItems.filter((item) => !item.ok).map((item) => item.label);
  const filledRequired = requiredItems.length - missing.length;
  const progress = Math.round((filledRequired / requiredItems.length) * 100);
  const sectionOk = (section: (typeof requiredItems)[number]['section']) =>
    requiredItems.filter((item) => item.section === section).every((item) => item.ok);

  const checklist = [
    { label: 'Dados pessoais', ok: sectionOk('pessoal') },
    { label: 'Documentação', ok: sectionOk('documentos') },
    { label: 'Morada e habilitações', ok: sectionOk('morada') && sectionOk('habilitacoes') },
    { label: 'Contrato e função', ok: sectionOk('profissional') },
    { label: 'Remuneração', ok: sectionOk('remuneracao') },
  ];

  const submitLabel = employee ? 'Guardar alterações' : 'Criar funcionário';
  const progressNote =
    missing.length === 0
      ? 'Todos os campos obrigatórios preenchidos'
      : `Faltam ${missing.length}: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ` +${missing.length - 3}` : ''}`;

  return (
    <div className="emp-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="emp-form-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="emp-form-title">{employee ? 'Editar funcionário' : 'Novo funcionário'}</h1>
              <p className="lead">
                {employee
                  ? `Atualize os dados de ${employee.name}. As alterações ao salário base sincronizam os lançamentos em aberto.`
                  : 'Preenche a ficha de admissão. O registo fica ligado à folha do período e ao portal do colaborador.'}
              </p>
              <div className="hero-actions">
                <button type="submit" form="employee-form" className="btn-primary">
                  <Check className="ic" />
                  {submitLabel}
                </button>
                <button type="button" className="btn-ghost" onClick={handleCancel}>
                  <ArrowLeft className="ic" />
                  Cancelar
                </button>
              </div>
            </div>

            <div className="queue progress" aria-label="Progresso do formulário">
              <div className="queue-head">
                <span className="queue-title">Progresso da ficha</span>
                <span className="live amber">
                  <i />
                  Em edição
                </span>
              </div>
              <div className="queue-total">
                <b>{progress}%</b>
                <span>campos obrigatórios preenchidos</span>
              </div>
              <div className="queue-bar" aria-hidden="true">
                <i style={{ width: `${progress}%` }} />
              </div>
              <div className="queue-foot">
                <span>{progressNote}</span>
              </div>
            </div>
          </div>
        </section>

        <form id="employee-form" onSubmit={handleSubmit} noValidate>
          <div className="row-2 start sections-rise">
            {/* Formulário */}
            <div className="form-col">
              {ocrConfidence && (
                <div className="ocr-note">
                  <ScanText className="ic" />
                  <div>
                    <strong>Dados extraídos do Bilhete de Identidade por OCR</strong>
                    <p>
                      Reveja os campos assinalados com OCR antes de guardar. Pode corrigir qualquer
                      valor.
                    </p>
                  </div>
                </div>
              )}

              {/* Dados pessoais */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-brand">
                    <UserRound className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Dados pessoais</h2>
                    <p className="sec-sub">Identificação e contactos do colaborador</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="photo-row">
                    <EmpAvatar
                      name={values.name || 'Novo colaborador'}
                      src={photoSrc}
                      className="av-xl"
                    />
                    <div className="min-w-0">
                      <p className="photo-title">Foto do colaborador</p>
                      <p className="photo-sub">
                        PNG ou JPG, máx. 5 MB. A imagem é redimensionada automaticamente.
                      </p>
                      <div className="photo-acts">
                        <input
                          ref={photoInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="sr-only"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = '';
                            void handlePhoto(file);
                          }}
                        />
                        <button
                          type="button"
                          className="btn-line sm"
                          onClick={() => photoInputRef.current?.click()}
                        >
                          <Camera className="ic" />
                          Carregar foto
                        </button>
                        <button
                          type="button"
                          className="btn-line sm"
                          disabled={!values.photoUrl}
                          onClick={handlePhotoRemove}
                        >
                          Remover
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="fgrid">
                    <DsField
                      label="Nome completo"
                      htmlFor="employee-name"
                      required
                      error={errors.name}
                      hint="Como aparecerá no diretório interno."
                      className="span-2"
                      badge={ocrBadge('name')}
                    >
                      <DsInput
                        id="employee-name"
                        value={values.name}
                        onChange={(event) => update('name', event.target.value)}
                        invalid={Boolean(errors.name)}
                        placeholder="Ex.: Joana Cardoso"
                        autoComplete="name"
                      />
                    </DsField>

                    <DsField
                      label="Data de nascimento"
                      htmlFor="employee-birthDate"
                      required
                      error={errors.birthDate}
                      badge={ocrBadge('birthDate')}
                    >
                      <DsInput
                        id="employee-birthDate"
                        type="date"
                        value={values.birthDate}
                        onChange={(event) => update('birthDate', event.target.value)}
                        invalid={Boolean(errors.birthDate)}
                      />
                    </DsField>

                    <DsField
                      label="Género"
                      htmlFor="employee-gender"
                      required
                      error={errors.gender}
                      badge={ocrBadge('gender')}
                    >
                      <DsSelect
                        id="employee-gender"
                        value={values.gender}
                        onChange={(event) =>
                          update('gender', event.target.value as FormValues['gender'])
                        }
                        invalid={Boolean(errors.gender)}
                        placeholder="Selecionar género"
                        options={GENDERS.map((gender) => ({ value: gender, label: gender }))}
                      />
                    </DsField>

                    <DsField
                      label="Estado civil"
                      htmlFor="employee-maritalStatus"
                      required
                      error={errors.maritalStatus}
                      badge={ocrBadge('maritalStatus')}
                    >
                      <DsSelect
                        id="employee-maritalStatus"
                        value={values.maritalStatus}
                        onChange={(event) =>
                          update('maritalStatus', event.target.value as FormValues['maritalStatus'])
                        }
                        invalid={Boolean(errors.maritalStatus)}
                        placeholder="Selecionar estado civil"
                        options={MARITAL_STATUSES.map((status) => ({ value: status, label: status }))}
                      />
                    </DsField>

                    <DsField
                      label="Nacionalidade"
                      htmlFor="employee-nationality"
                      required
                      error={errors.nationality}
                      hint="Comece a escrever para ver sugestões. Tab aceita a sugestão."
                      badge={ocrBadge('nationality')}
                    >
                      <DsAutocomplete
                        id="employee-nationality"
                        value={values.nationality}
                        onChange={(next) => update('nationality', next)}
                        suggestions={NATIONALITY_SUGGESTIONS}
                        invalid={Boolean(errors.nationality)}
                        placeholder="Angolana"
                      />
                    </DsField>

                    <DsField
                      label="Naturalidade"
                      htmlFor="employee-birthPlace"
                      optional
                      hint="Província ou município de nascimento."
                      badge={ocrBadge('birthPlace')}
                    >
                      <DsAutocomplete
                        id="employee-birthPlace"
                        value={values.birthPlace}
                        onChange={(next) => update('birthPlace', next)}
                        suggestions={birthPlaceOptions}
                        placeholder="Ex.: Luanda"
                      />
                    </DsField>

                    <DsField
                      label="E-mail"
                      htmlFor="employee-email"
                      optional
                      error={errors.email}
                      hint="Opcional se indicar telefone angolano. Usado para acesso e convites."
                    >
                      <DsInput
                        id="employee-email"
                        type="email"
                        value={values.email}
                        onChange={(event) => update('email', event.target.value)}
                        invalid={Boolean(errors.email)}
                        placeholder="nome@empresa.com"
                        autoComplete="email"
                      />
                    </DsField>

                    <DsField
                      label="Telefone"
                      htmlFor="employee-phone"
                      optional
                      error={errors.phone}
                      hint="Telefone angolano. Obrigatório se não indicar e-mail."
                    >
                      <DsInput
                        id="employee-phone"
                        type="tel"
                        value={values.phone}
                        onChange={(event) => update('phone', event.target.value)}
                        placeholder="+244 900 000 000"
                        autoComplete="tel"
                        invalid={Boolean(errors.phone)}
                      />
                    </DsField>
                  </div>
                </div>
              </section>

              {/* Documentação */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-info">
                    <FileText className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Documentação e segurança social</h2>
                    <p className="sec-sub">NIF, NISS e documento de identificação</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="NIF"
                      htmlFor="employee-nif"
                      required
                      error={errors.nif}
                      hint="Para cidadãos nacionais é o número do BI (ex.: 001234567LA012)."
                      badge={ocrBadge('nif')}
                    >
                      <DsInput
                        id="employee-nif"
                        value={values.nif}
                        onChange={(event) =>
                          update(
                            'nif',
                            event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 14)
                          )
                        }
                        placeholder="Ex.: 004123456"
                        autoComplete="off"
                        invalid={Boolean(errors.nif)}
                      />
                    </DsField>

                    <DsField
                      label="NISS"
                      htmlFor="employee-niss"
                      required
                      error={errors.niss}
                      hint="Número de beneficiário da Segurança Social (INSS)."
                    >
                      <DsInput
                        id="employee-niss"
                        inputMode="numeric"
                        value={values.niss}
                        onChange={(event) =>
                          update('niss', event.target.value.replace(/\D/g, '').slice(0, 11))
                        }
                        placeholder="Ex.: 123456789"
                        invalid={Boolean(errors.niss)}
                      />
                    </DsField>

                    <DsField
                      label="Tipo de documento"
                      htmlFor="employee-documentType"
                      required
                      error={errors.documentType}
                      badge={ocrBadge('documentType')}
                    >
                      <DsSelect
                        id="employee-documentType"
                        value={values.documentType}
                        onChange={(event) =>
                          update('documentType', event.target.value as FormValues['documentType'])
                        }
                        invalid={Boolean(errors.documentType)}
                        placeholder="Selecionar documento"
                        options={DOCUMENT_TYPES.map((type) => ({ value: type, label: type }))}
                      />
                    </DsField>

                    <DsField
                      label="Número do documento"
                      htmlFor="employee-documentNumber"
                      required
                      error={errors.documentNumber}
                      badge={ocrBadge('documentNumber')}
                    >
                      <DsInput
                        id="employee-documentNumber"
                        value={values.documentNumber}
                        onChange={(event) => update('documentNumber', event.target.value)}
                        invalid={Boolean(errors.documentNumber)}
                        placeholder="Ex.: 001234567LA012"
                      />
                    </DsField>

                    <DsField
                      label="Data de emissão"
                      htmlFor="employee-documentIssuedAt"
                      required
                      error={errors.documentIssuedAt}
                      badge={ocrBadge('documentIssuedAt')}
                    >
                      <DsInput
                        id="employee-documentIssuedAt"
                        type="date"
                        value={values.documentIssuedAt}
                        onChange={(event) => update('documentIssuedAt', event.target.value)}
                        invalid={Boolean(errors.documentIssuedAt)}
                      />
                    </DsField>

                    <DsField
                      label="Data de validade"
                      htmlFor="employee-documentExpiresAt"
                      required
                      error={errors.documentExpiresAt}
                      badge={ocrBadge('documentExpiresAt')}
                    >
                      <DsInput
                        id="employee-documentExpiresAt"
                        type="date"
                        value={values.documentExpiresAt}
                        onChange={(event) => update('documentExpiresAt', event.target.value)}
                        invalid={Boolean(errors.documentExpiresAt)}
                      />
                    </DsField>
                  </div>
                </div>
              </section>

              {/* Morada */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-amber">
                    <MapPin className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Morada</h2>
                    <p className="sec-sub">Residência declarada pelo colaborador</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="Morada completa"
                      htmlFor="employee-address"
                      required
                      error={errors.address}
                      className="span-2"
                      badge={ocrBadge('address')}
                    >
                      <DsInput
                        id="employee-address"
                        value={values.address}
                        onChange={(event) => update('address', event.target.value)}
                        invalid={Boolean(errors.address)}
                        placeholder="Rua, número, bairro"
                      />
                    </DsField>
                  </div>
                </div>
              </section>

              {/* Habilitações */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-mint">
                    <GraduationCap className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Habilitações literárias</h2>
                    <p className="sec-sub">Formação académica registada</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="Nível académico"
                      htmlFor="employee-educationLevel"
                      required
                      error={errors.educationLevel}
                    >
                      <DsSelect
                        id="employee-educationLevel"
                        value={values.educationLevel}
                        onChange={(event) =>
                          update(
                            'educationLevel',
                            event.target.value as FormValues['educationLevel']
                          )
                        }
                        invalid={Boolean(errors.educationLevel)}
                        placeholder="Selecionar nível"
                        options={EDUCATION_LEVELS.map((level) => ({ value: level, label: level }))}
                      />
                    </DsField>
                  </div>
                </div>
              </section>

              {/* Informação profissional */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-info">
                    <Briefcase className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Informação profissional</h2>
                    <p className="sec-sub">Departamento, cargo e condições de trabalho</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="Departamento"
                      htmlFor="employee-department"
                      required
                      error={errors.department}
                      hint="Equipa a que o colaborador pertence."
                    >
                      <DsSelect
                        id="employee-department"
                        value={values.department}
                        onChange={(event) => update('department', event.target.value)}
                        invalid={Boolean(errors.department)}
                        placeholder="Selecionar departamento"
                        options={buildSelectOptions(
                          departments.map((department) => department.name),
                          values.department
                        )}
                      />
                    </DsField>

                    <DsField
                      label="Cargo"
                      htmlFor="employee-role"
                      required
                      error={errors.role}
                      hint="Função exercida atualmente."
                    >
                      <DsSelect
                        id="employee-role"
                        value={values.role}
                        onChange={(event) => update('role', event.target.value)}
                        invalid={Boolean(errors.role)}
                        placeholder="Selecionar cargo"
                        options={buildSelectOptions(
                          roles.map((role) => role.name),
                          values.role
                        )}
                      />
                    </DsField>

                    <DsField
                      label="Categoria profissional"
                      htmlFor="employee-professionalCategory"
                      required
                      error={errors.professionalCategory}
                      hint="Sugestões a partir das categorias já usadas na empresa."
                    >
                      <DsAutocomplete
                        id="employee-professionalCategory"
                        value={values.professionalCategory}
                        onChange={(next) => update('professionalCategory', next)}
                        suggestions={categoryOptions}
                        invalid={Boolean(errors.professionalCategory)}
                        placeholder="Ex.: Técnico Superior"
                      />
                    </DsField>

                    <DsField
                      label="Centro de trabalho"
                      htmlFor="employee-workCenter"
                      required
                      error={errors.workCenter}
                      hint="Sugestões a partir dos centros já registados."
                    >
                      <DsAutocomplete
                        id="employee-workCenter"
                        value={values.workCenter}
                        onChange={(next) => update('workCenter', next)}
                        suggestions={workCenterOptions}
                        invalid={Boolean(errors.workCenter)}
                        placeholder="Ex.: Sede - Luanda"
                      />
                    </DsField>

                    <DsField
                      label="Data de admissão"
                      htmlFor="employee-joinDate"
                      required
                      error={errors.joinDate}
                      hint="Início efetivo do contrato."
                    >
                      <DsInput
                        id="employee-joinDate"
                        type="date"
                        value={values.joinDate}
                        onChange={(event) => update('joinDate', event.target.value)}
                        invalid={Boolean(errors.joinDate)}
                      />
                    </DsField>

                    <DsField label="Tipo de contrato" hint="Define o regime aplicado na folha.">
                      <div className="seg" role="radiogroup" aria-label="Tipo de contrato">
                        {CONTRACT_TYPES.map((contract) => (
                          <label key={contract} className={values.contract === contract ? 'on' : ''}>
                            <input
                              type="radio"
                              name="employee-contract"
                              value={contract}
                              checked={values.contract === contract}
                              onChange={() => update('contract', contract)}
                            />
                            {contract}
                          </label>
                        ))}
                      </div>
                    </DsField>

                    <DsField
                      label="Fim do contrato"
                      htmlFor="employee-contractEndDate"
                      error={errors.contractEndDate}
                      hint="Deixe vazio se não houver data de fim."
                    >
                      <DsInput
                        id="employee-contractEndDate"
                        type="date"
                        value={values.contractEndDate}
                        onChange={(event) => update('contractEndDate', event.target.value)}
                        invalid={Boolean(errors.contractEndDate)}
                      />
                    </DsField>

                    <DsField
                      label="Situação profissional"
                      htmlFor="employee-professionalSituation"
                      required
                      error={errors.professionalSituation}
                    >
                      <DsSelect
                        id="employee-professionalSituation"
                        value={values.professionalSituation}
                        onChange={(event) =>
                          update(
                            'professionalSituation',
                            event.target.value as FormValues['professionalSituation']
                          )
                        }
                        invalid={Boolean(errors.professionalSituation)}
                        placeholder="Selecionar situação"
                        options={PROFESSIONAL_SITUATIONS.map((situation) => ({
                          value: situation,
                          label: situation,
                        }))}
                      />
                    </DsField>

                    <DsField
                      label="Horas de trabalho diárias"
                      htmlFor="employee-dailyHours"
                      required
                      error={errors.dailyHours}
                    >
                      <DsInput
                        id="employee-dailyHours"
                        type="number"
                        min={1}
                        max={24}
                        value={values.dailyHours}
                        onChange={(event) => update('dailyHours', event.target.value)}
                        invalid={Boolean(errors.dailyHours)}
                      />
                    </DsField>

                    <DsField
                      label="Horas de trabalho semanais"
                      htmlFor="employee-weeklyHours"
                      required
                      error={errors.weeklyHours}
                    >
                      <DsInput
                        id="employee-weeklyHours"
                        type="number"
                        min={1}
                        max={168}
                        value={values.weeklyHours}
                        onChange={(event) => update('weeklyHours', event.target.value)}
                        invalid={Boolean(errors.weeklyHours)}
                      />
                    </DsField>
                  </div>
                </div>
              </section>

              {/* Remuneração */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-mint">
                    <Wallet className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Remuneração</h2>
                    <p className="sec-sub">
                      O salário base é usado como referência na folha de pagamento deste colaborador.
                    </p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="Salário base"
                      htmlFor="employee-salary"
                      required
                      error={errors.salary}
                      hint="Valor bruto mensal em kwanzas (AOA)."
                    >
                      <div className="money">
                        <DsInput
                          id="employee-salary"
                          type="text"
                          inputMode="numeric"
                          value={values.salary}
                          onChange={(event) => update('salary', maskMoneyInput(event.target.value))}
                          invalid={Boolean(errors.salary)}
                          placeholder="Ex.: 480.000"
                        />
                        <span className="cur">AOA</span>
                      </div>
                    </DsField>

                    <DsField
                      label="Bónus mensal"
                      htmlFor="employee-bonus"
                      optional
                      error={errors.bonus}
                      hint="Bónus fixo mensal (AOA). Entra automaticamente na folha."
                    >
                      <div className="money">
                        <DsInput
                          id="employee-bonus"
                          type="text"
                          inputMode="numeric"
                          value={values.bonus}
                          onChange={(event) => update('bonus', maskMoneyInput(event.target.value))}
                          invalid={Boolean(errors.bonus)}
                          placeholder="Ex.: 25.000"
                        />
                        <span className="cur">AOA</span>
                      </div>
                    </DsField>

                    <div className="span-2">
                      <p className="photo-title">Subsídios mensais</p>
                      <p className="photo-sub" style={{ marginBottom: 10 }}>
                        Ex.: Transporte — 150.000 AOA. Todos entram automaticamente na folha.
                      </p>
                      {values.extraAllowances.map((item, index) => (
                        <div key={item.id}>
                          <div className="sub-row">
                            <input
                              id={`employee-extra-${index}-label`}
                              value={item.label}
                              onChange={(event) => {
                                const next = [...values.extraAllowances];
                                next[index] = { ...item, label: event.target.value };
                                update('extraAllowances', next);
                              }}
                              placeholder="Nome (ex.: Transporte)"
                              aria-label="Nome do subsídio"
                              aria-invalid={
                                Boolean(errors[`extra-${index}` as keyof FormValues]) || undefined
                              }
                            />
                            <div className="money">
                              <input
                                id={`employee-extra-${index}-amount`}
                                type="text"
                                inputMode="numeric"
                                value={item.amount}
                                onChange={(event) => {
                                  const next = [...values.extraAllowances];
                                  next[index] = {
                                    ...item,
                                    amount: maskMoneyInput(event.target.value),
                                  };
                                  update('extraAllowances', next);
                                }}
                                placeholder="150.000"
                                aria-label="Valor do subsídio"
                                aria-invalid={
                                  Boolean(errors[`extra-${index}` as keyof FormValues]) ||
                                  undefined
                                }
                              />
                              <span className="cur">AOA</span>
                            </div>
                            <button
                              type="button"
                              className="ico-act danger"
                              onClick={() =>
                                update(
                                  'extraAllowances',
                                  values.extraAllowances.filter((_, i) => i !== index)
                                )
                              }
                              aria-label="Remover subsídio"
                            >
                              <Trash2 className="ic" />
                            </button>
                          </div>
                          {errors[`extra-${index}` as keyof FormValues] && (
                            <p
                              role="alert"
                              style={{ margin: '-4px 0 8px', fontSize: 11, color: 'var(--rose-ink)' }}
                            >
                              {errors[`extra-${index}` as keyof FormValues]}
                            </p>
                          )}
                        </div>
                      ))}
                      {values.extraAllowances.length > 0 && (
                        <p className="subtotal">
                          Subtotal de subsídios: <b>{formatMoney(allowancesTotal)} AOA</b>
                        </p>
                      )}
                      <button
                        type="button"
                        className="btn-line sm"
                        onClick={() =>
                          update('extraAllowances', [
                            ...values.extraAllowances,
                            { id: crypto.randomUUID(), label: '', amount: '' },
                          ])
                        }
                      >
                        <Plus className="ic" />
                        Adicionar subsídio
                      </button>
                    </div>
                  </div>

                  <div className="impact">
                    <p className="i-lbl">Impacto mensal na folha</p>
                    <p className="i-val num">
                      {formatMoney(salary)} <span>AOA / mês</span>
                    </p>
                  </div>
                </div>
              </section>

              {/* Contacto de emergência */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-amber">
                    <Phone className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Contacto de emergência</h2>
                    <p className="sec-sub">Pessoa a contactar em caso de necessidade</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="Parentesco"
                      htmlFor="employee-emergencyContactRelation"
                      optional
                      hint="Comece a escrever para ver sugestões."
                    >
                      <DsAutocomplete
                        id="employee-emergencyContactRelation"
                        value={values.emergencyContactRelation}
                        onChange={(next) => update('emergencyContactRelation', next)}
                        suggestions={RELATION_SUGGESTIONS}
                        placeholder="Ex.: Cônjuge, mãe, irmão"
                      />
                    </DsField>

                    <DsField
                      label="Telefone de emergência"
                      htmlFor="employee-emergencyContactPhone"
                      optional
                      error={errors.emergencyContactPhone}
                    >
                      <DsInput
                        id="employee-emergencyContactPhone"
                        type="tel"
                        value={values.emergencyContactPhone}
                        onChange={(event) => update('emergencyContactPhone', event.target.value)}
                        invalid={Boolean(errors.emergencyContactPhone)}
                        placeholder="+244 900 000 000"
                      />
                    </DsField>
                  </div>
                </div>
              </section>

              {/* Dados bancários */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-info">
                    <Banknote className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Dados bancários e agregado familiar</h2>
                    <p className="sec-sub">Conta usada para pagamento de salários</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="fgrid">
                    <DsField
                      label="IBAN"
                      htmlFor="employee-iban"
                      optional
                      error={errors.iban}
                      hint="Conta usada para pagamento de salários."
                    >
                      <DsInput
                        id="employee-iban"
                        value={values.iban}
                        onChange={(event) => update('iban', event.target.value.toUpperCase())}
                        invalid={Boolean(errors.iban)}
                        placeholder="AO06000600000123456789101"
                      />
                    </DsField>

                    <DsField
                      label="Observações"
                      htmlFor="employee-notes"
                      optional
                      hint="Visível apenas para administradores de RH."
                      className="span-2"
                    >
                      <DsTextarea
                        id="employee-notes"
                        value={values.notes}
                        onChange={(event) => update('notes', event.target.value)}
                        rows={3}
                        placeholder="Notas internas sobre o colaborador, competências relevantes, etc."
                      />
                    </DsField>
                  </div>
                </div>
              </section>

              {/* Estado */}
              <section className="card">
                <div className="sec-head">
                  <span className="sec-ico tint-brand">
                    <Check className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title">Estado</h2>
                    <p className="sec-sub">Visibilidade do colaborador nas listas operacionais</p>
                  </div>
                </div>
                <div className="card-body">
                  <label className="switch-row">
                    <input
                      type="checkbox"
                      checked={values.active}
                      onChange={(event) => update('active', event.target.checked)}
                      aria-label="Funcionário ativo"
                    />
                    <span className={`switch ${values.active ? 'on' : ''}`} aria-hidden="true">
                      <i />
                    </span>
                    <span className="switch-txt">
                      <strong>{values.active ? 'Funcionário ativo' : 'Funcionário inativo'}</strong>
                      <p>
                        Colaboradores inativos mantêm o histórico, mas não aparecem nas listas
                        operacionais.
                      </p>
                    </span>
                  </label>
                </div>
              </section>
            </div>

            {/* Coluna lateral */}
            <aside className="side-col">
              <section className="card" aria-label="Resumo do funcionário">
                <div className="card-body">
                  <div className="side-id">
                    <EmpAvatar
                      name={values.name || 'Novo colaborador'}
                      src={photoSrc}
                      className="av-xl"
                    />
                    <div className="min-w-0">
                      <p className="side-name">{values.name.trim() || 'Novo colaborador'}</p>
                      <p className="side-meta">
                        {values.role.trim() || 'Sem cargo definido'} ·{' '}
                        {values.department || 'Sem departamento'}
                      </p>
                      <div className="side-chips">
                        <span className={`chip ${values.active ? 'mint' : 'neutral'}`}>
                          {values.active ? 'Ativo' : 'Inativo'}
                        </span>
                        <span className="chip brand">{values.contract}</span>
                      </div>
                    </div>
                  </div>

                  <div className="money-rows">
                    <div className="mrow">
                      <span>Salário base</span>
                      <b className="num">{formatMoney(salaryNumber)} AOA</b>
                    </div>
                    <div className="mrow">
                      <span>Bónus</span>
                      <b className="num">{formatMoney(bonusNumber)} AOA</b>
                    </div>
                    <div className="mrow">
                      <span>Subsídios</span>
                      <b className="num">{formatMoney(allowancesTotal)} AOA</b>
                    </div>
                    <div className="mrow total">
                      <span>Total mensal</span>
                      <b className="num">
                        {formatMoney(salary)} <small>AOA</small>
                      </b>
                    </div>
                  </div>

                  <div className="checklist">
                    {checklist.map((item) => (
                      <div key={item.label} className={`chk${item.ok ? '' : ' todo'}`}>
                        <span className="ok">
                          {item.ok ? (
                            <Check className="ic" />
                          ) : (
                            <AlertCircle className="ic" />
                          )}
                        </span>
                        {item.label}
                      </div>
                    ))}
                    {missing.length > 0 && (
                      <div className="chk todo">
                        <span className="ok">
                          <AlertCircle className="ic" />
                        </span>
                        {plural(missing.length, 'campo obrigatório em falta', 'campos obrigatórios em falta')}
                      </div>
                    )}
                  </div>

                  <div className="side-acts">
                    <button type="submit" className="btn-solid">
                      <Check className="ic" />
                      {submitLabel}
                    </button>
                    <button type="button" className="btn-line full" onClick={handleCancel}>
                      Cancelar
                    </button>
                  </div>
                  <p className="side-note">
                    Campos com <span className="req">*</span> são obrigatórios.
                  </p>
                </div>
              </section>

              <div className="decision-note">
                <span className="dn-ico" aria-hidden="true">
                  <ShieldCheck className="ic" />
                </span>
                <div>
                  <strong>Ligado à folha e ao portal</strong>
                  <p>
                    O salário e os subsídios entram na folha do período de admissão. O convite dá
                    acesso ao portal do colaborador.
                  </p>
                </div>
              </div>
            </aside>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DetailItem {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
}

function DetailCard({ title, description, items }: { title: string; description?: string; items: DetailItem[] }) {
  return (
    <DsCard>
      <DsCardHeader className="border-b border-ds-line-soft">
        <div>
          <DsCardTitle>{title}</DsCardTitle>
          {description && <DsCardDescription>{description}</DsCardDescription>}
        </div>
      </DsCardHeader>
      <dl className="divide-y divide-ds-line-soft">
        {items.map((item) => (
          <div key={item.label} className="flex items-start gap-3 px-5 py-3">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-ds-sm bg-ds-surface-muted text-ds-muted">
              <item.icon className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <dt className="text-ds-micro font-bold text-ds-muted">{item.label}</dt>
              <dd className="mt-0.5 break-words text-ds-label font-medium text-ds-ink">{item.value}</dd>
            </div>
          </div>
        ))}
      </dl>
    </DsCard>
  );
}

function MoneyRow({ label, value, negative = false, strong = false }: { label: string; value: number; negative?: boolean; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={cn('text-ds-label', strong ? 'font-bold text-ds-ink' : 'text-ds-muted')}>{label}</span>
      <span
        className={cn(
          'tabular-nums',
          strong ? 'text-ds-heading font-bold text-ds-brand-ink' : 'text-ds-label font-medium text-ds-ink'
        )}
      >
        {negative && value > 0 ? '− ' : ''}
        {formatMoney(value)} <span className="text-ds-xs font-normal text-ds-subtle">AOA</span>
      </span>
    </div>
  );
}

interface EmployeeProfileProps {
  employee: Employee;
  payrollEntry: PayrollEntry | null;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onInvite: () => void;
}

type ProfileTab = 'resumo' | 'caracterizacao' | 'jornada' | 'ausencias' | 'remuneracao';

const PROFILE_TABS: { id: ProfileTab; label: string }[] = [
  { id: 'resumo', label: 'Resumo' },
  { id: 'caracterizacao', label: 'Caracterização' },
  { id: 'jornada', label: 'Jornada' },
  { id: 'ausencias', label: 'Ausências' },
  { id: 'remuneracao', label: 'Remuneração' },
];

const minutesOnRecord = (entry: string, exit: string) => {
  const [entryHours, entryMinutes] = entry.split(':').map(Number);
  const [exitHours, exitMinutes] = exit.split(':').map(Number);
  if ([entryHours, entryMinutes, exitHours, exitMinutes].some((value) => Number.isNaN(value))) {
    return null;
  }
  const total = exitHours * 60 + exitMinutes - (entryHours * 60 + entryMinutes);
  return total > 0 ? total : null;
};

function EmployeeProfile({ employee, payrollEntry, onBack, onEdit, onDelete, onInvite }: EmployeeProfileProps) {
  const { attendance, leaveRequests, payroll, leaveBalance } = useHr();
  const [tab, setTab] = useState<ProfileTab>('resumo');

  const allowances = payrollEntry?.allowances ?? 0;
  const deductions = payrollEntry?.deductions ?? 0;
  const net = payrollEntry
    ? payrollNet(payrollEntry)
    : Math.max(employee.salary + allowances - deductions, 0);

  const employeeAttendance = attendance
    .filter((record) => record.employeeId === employee.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const employeeLeave = leaveRequests
    .filter((request) => request.employeeId === employee.id)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
  const employeePayroll = payroll
    .filter((entry) => entry.employeeId === employee.id)
    .sort((a, b) => b.period.localeCompare(a.period));
  const balance = leaveBalance(employee.id, new Date().getFullYear());
  const show = (value: unknown) => {
    if (value === undefined || value === null) return <span className="text-ds-subtle">Não indicado</span>;
    const text = String(value).trim();
    return text ? text : <span className="text-ds-subtle">Não indicado</span>;
  };
  const showDate = (value?: string) =>
    value ? formatDateHuman(value) : <span className="text-ds-subtle">Não indicado</span>;

    const contactItems: DetailItem[] = [
    {
      icon: Mail,
      label: 'E-mail',
      value: employee.email ? (
        <a href={`mailto:${employee.email}`} className="text-ds-brand hover:underline">
          {employee.email}
        </a>
      ) : (
        <span className="text-ds-subtle">Não indicado</span>
      ),
    },
    {
      icon: Phone,
      label: 'Telefone',
      value: employee.phone ? (
        <a href={`tel:${employee.phone.replace(/\s/g, '')}`} className="text-ds-brand hover:underline">
          {employee.phone}
        </a>
      ) : (
        <span className="text-ds-subtle">Não indicado</span>
      ),
    },
  ];

  const professionalItems: DetailItem[] = [
    { icon: Building2, label: 'Departamento', value: employee.department },
    { icon: Briefcase, label: 'Cargo', value: employee.role },
    { icon: FileText, label: 'Tipo de contrato', value: employee.contract },
    { icon: CalendarDays, label: 'Data de admissão', value: formatDateHuman(employee.joinDate) },
    { icon: CalendarDays, label: 'Tempo de casa', value: formatTenure(employee.joinDate) },
    { icon: UserRound, label: 'Número de colaborador', value: employee.employeeNumber },
    { icon: FileText, label: 'NIF', value: employee.nif || 'Não indicado' },
  ];

  const personalCharacterization: DetailItem[] = [
    { icon: CalendarDays, label: 'Data de nascimento', value: showDate(employee.birthDate) },
    { icon: UserRound, label: 'Género', value: show(employee.gender) },
    { icon: UserRound, label: 'Estado civil', value: show(employee.maritalStatus) },
    { icon: MapPin, label: 'Nacionalidade', value: show(employee.nationality) },
    { icon: MapPin, label: 'Naturalidade', value: show(employee.birthPlace) },
    { icon: Phone, label: 'Parentesco', value: show(employee.emergencyContactRelation) },
    { icon: Phone, label: 'Telefone de emergência', value: show(employee.emergencyContactPhone) },
  ];

  const documentItems: DetailItem[] = [
    { icon: FileText, label: 'NIF', value: show(employee.nif) },
    { icon: FileText, label: 'NISS', value: show(employee.niss) },
    { icon: FileText, label: 'Tipo de documento', value: show(employee.documentType) },
    { icon: FileText, label: 'Número do documento', value: show(employee.documentNumber) },
    { icon: CalendarDays, label: 'Emissão', value: showDate(employee.documentIssuedAt) },
    { icon: CalendarDays, label: 'Validade', value: showDate(employee.documentExpiresAt) },
  ];

  const addressItems: DetailItem[] = [
    { icon: MapPin, label: 'Morada', value: show(employee.address) },
  ];

  const educationItems: DetailItem[] = [
    { icon: GraduationCap, label: 'Nível académico', value: show(employee.educationLevel) },
  ];

  const professionalCharacterization: DetailItem[] = [
    { icon: Briefcase, label: 'Categoria profissional', value: show(employee.professionalCategory) },
    { icon: Building2, label: 'Centro de trabalho', value: show(employee.workCenter) },
    { icon: UserRound, label: 'Situação profissional', value: show(employee.professionalSituation) },
    { icon: Clock, label: 'Horas diárias', value: employee.dailyHours !== undefined ? `${employee.dailyHours}h` : show(undefined) },
    { icon: Clock, label: 'Horas semanais', value: employee.weeklyHours !== undefined ? `${employee.weeklyHours}h` : show(undefined) },
    { icon: CalendarDays, label: 'Fim do contrato', value: showDate(employee.contractEndDate) },
  ];

  const bankItems: DetailItem[] = [
    { icon: Wallet, label: 'IBAN', value: show(employee.iban) },
    { icon: Wallet, label: 'Subsídio mensal', value: employee.allowance ? `${formatMoney(employee.allowance)} AOA` : show(undefined) },
    { icon: Wallet, label: 'Bónus mensal', value: employee.bonus ? `${formatMoney(employee.bonus)} AOA` : show(undefined) },
    ...(employee.extraAllowances ?? []).filter((item) => item.amount > 0).map((item) => ({ icon: Wallet, label: item.label, value: `${formatMoney(item.amount)} AOA` })),
  ];

  return (
    <div className="space-y-5">
      <DsPageHeader
        title={employee.name}
        onBack={onBack}
        breadcrumbs={
          <div className="flex items-center gap-1.5 text-ds-xs text-ds-muted">
            <Users className="h-3.5 w-3.5" />
            <span>Funcionários</span>
            <span aria-hidden="true">/</span>
            <span className="text-ds-body">Ficha do colaborador</span>
          </div>
        }
        actions={
          <>
            <DsButton variant="secondary" size="md" onClick={onInvite}>
              <UserPlus className="h-4 w-4" />
              Portal do colaborador
            </DsButton>
            <DsButton variant="secondary" size="md" onClick={onEdit}>
              <Pencil className="h-4 w-4" />
              Editar
            </DsButton>
            <DsButton variant="danger" size="md" onClick={onDelete}>
              <Trash2 className="h-4 w-4" />
              Eliminar
            </DsButton>
          </>
        }
      />

      <DsCard className="overflow-hidden">
        <div className="bg-ds-brand-gradient px-6 py-6">
          <div className="flex flex-wrap items-center gap-5">
            <DsAvatar
              name={employee.name}
              src={mediaSrc(employee.photoUrl)}
              size="xl"
              className="bg-white/15 text-white"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-ds-title font-bold tracking-tight text-white">{employee.name}</h2>
                <DsBadge tone={employee.status === 'Ativo' ? 'success' : 'warning'} dot>
                  {employee.status}
                </DsBadge>
              </div>
              <p className="mt-1 text-ds-body text-white/85">
                {employee.role} · {employee.department}
              </p>
              <p className="mt-1 text-ds-xs text-white/65">
                Colaborador desde {formatDateHuman(employee.joinDate)} · {formatTenure(employee.joinDate)} de casa
              </p>
            </div>
          </div>
        </div>
      </DsCard>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <DsStatCard label="Salário base" value={formatMoney(employee.salary)} icon={Wallet} tone="brand" hint="AOA · mensal" />
        <DsStatCard
          label="Líquido na folha"
          value={formatMoney(net)}
          icon={Banknote}
          tone="success"
          hint={payrollEntry ? payrollEntry.status.toLowerCase() : 'sem lançamento'}
        />
        <DsStatCard label="Tempo de casa" value={formatTenure(employee.joinDate)} icon={CalendarDays} tone="info" hint={`desde ${formatDateShort(employee.joinDate)}`} />
        <DsStatCard
          label="Contrato"
          value={employee.contract}
          icon={FileText}
          tone="warning"
          hint={employee.status === 'Ativo' ? 'colaborador ativo' : 'colaborador inativo'}
        />
      </div>

      <div
        role="tablist"
        aria-label="Secções da ficha do colaborador"
        className="flex flex-wrap gap-1 rounded-ds border border-ds-line bg-ds-surface p-1"
      >
        {PROFILE_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              'rounded-ds-sm px-3.5 py-2 text-ds-label transition-colors focus-visible:ring-2 focus-visible:ring-ds-ring',
              tab === item.id
                ? 'bg-ds-brand-soft font-semibold text-ds-brand-ink'
                : 'text-ds-body hover:bg-ds-brand-soft hover:text-ds-brand-ink'
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'resumo' && (
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <DetailCard
            title="Informação profissional"
            description="Vínculo atual do colaborador com a empresa."
            items={professionalItems}
          />

          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Remuneração</DsCardTitle>
                <DsCardDescription>Valores mensais em kwanzas (AOA).</DsCardDescription>
              </div>
              {payrollEntry && (
                <DsBadge tone={PAYROLL_TONE[payrollEntry.status]} dot>
                  {payrollEntry.status}
                </DsBadge>
              )}
            </DsCardHeader>
            <div className="space-y-2.5 px-5 py-4">
              <MoneyRow label="Salário base" value={employee.salary} />
              <MoneyRow label="Subsídios" value={allowances} />
              <MoneyRow label="Descontos" value={deductions} negative />
              <div className="border-t border-ds-line-soft pt-2.5">
                <MoneyRow label="Líquido a pagar" value={net} strong />
              </div>
            </div>
            <DsCardFooter className="bg-ds-surface-muted text-ds-xs text-ds-subtle">
              {payrollEntry
                ? 'Os valores de subsídios e descontos são geridos na Folha de Pagamento.'
                : 'Ainda não existe lançamento deste colaborador na folha de pagamento.'}
            </DsCardFooter>
          </DsCard>

          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Observações</DsCardTitle>
                <DsCardDescription>Notas internas visíveis apenas para administradores de RH.</DsCardDescription>
              </div>
            </DsCardHeader>
            <DsCardBody className="pt-4">
              <p className={cn('text-ds-label', employee.notes ? 'text-ds-body' : 'text-ds-subtle')}>
                {employee.notes || 'Sem observações registadas.'}
              </p>
            </DsCardBody>
          </DsCard>
        </div>

        <div className="space-y-4">
          <DetailCard title="Contactos" description="Canais diretos do colaborador." items={contactItems} />

          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Folha de pagamento</DsCardTitle>
                <DsCardDescription>Estado do lançamento atual.</DsCardDescription>
              </div>
            </DsCardHeader>
            <DsCardBody className="space-y-3 pt-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-ds-label text-ds-muted">Estado</span>
                {payrollEntry ? (
                  <DsBadge tone={PAYROLL_TONE[payrollEntry.status]} dot>
                    {payrollEntry.status}
                  </DsBadge>
                ) : (
                  <DsBadge tone="neutral">Sem lançamento</DsBadge>
                )}
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-ds-label text-ds-muted">Salário base</span>
                <span className="text-ds-label font-semibold text-ds-ink tabular-nums">
                  {formatMoney(employee.salary)} AOA
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-ds-label text-ds-muted">Líquido</span>
                <span className="text-ds-label font-semibold text-ds-ink tabular-nums">{formatMoney(net)} AOA</span>
              </div>
              <p className="border-t border-ds-line-soft pt-3 text-ds-xs text-ds-subtle">
                Alterações ao salário base atualizam lançamentos em aberto. Períodos já pagos mantêm o valor histórico.
              </p>
            </DsCardBody>
          </DsCard>
        </div>
      </div>
      )}

      {tab === 'caracterizacao' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <DetailCard
            title="Identificação pessoal"
            description="Dados usados no mapa de caracterização e nos reportes legais."
            items={personalCharacterization}
          />
          <DetailCard
            title="Documentação e segurança social"
            description="Identificação civil, NIF e inscrição no INSS."
            items={documentItems}
          />
          <DetailCard title="Morada" description="Residência declarada pelo colaborador." items={addressItems} />
          <DetailCard title="Habilitações literárias" description="Formação académica registada." items={educationItems} />
          <DetailCard
            title="Caracterização profissional"
            description="Profissão, categoria e condições de trabalho para o RENT."
            items={professionalCharacterization}
          />
          <DetailCard
            title="Dados bancários e agregado"
            description="Informação de pagamento e dependentes."
            items={bankItems}
          />
        </div>
      )}

      {tab === 'jornada' && (
        <DsCard>
          <DsCardHeader className="border-b border-ds-line-soft">
            <div>
              <DsCardTitle>Jornada</DsCardTitle>
              <DsCardDescription>Registos de frequência mais recentes deste colaborador.</DsCardDescription>
            </div>
          </DsCardHeader>
          {employeeAttendance.length === 0 ? (
            <DsCardBody className="py-10 text-center text-ds-sm text-ds-muted">
              Sem registos de ponto para este colaborador.
            </DsCardBody>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left" aria-label="Jornada do colaborador">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro text-ds-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2.5 font-bold">Data</th>
                    <th scope="col" className="px-5 py-2.5 font-bold">Entrada</th>
                    <th scope="col" className="px-5 py-2.5 font-bold">Saída</th>
                    <th scope="col" className="px-5 py-2.5 font-bold">Horas</th>
                    <th scope="col" className="px-5 py-2.5 font-bold">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {employeeAttendance.map((record) => {
                    const minutes = minutesOnRecord(record.entry, record.exit);
                    return (
                      <tr key={record.id} className="border-b border-ds-line-soft last:border-b-0">
                        <td className="px-5 py-2.5 text-ds-sm text-ds-body tabular-nums">{formatDateShort(record.date)}</td>
                        <td className="px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">{record.entry || '—'}</td>
                        <td className="px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">{record.exit || '—'}</td>
                        <td className="px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">
                          {minutes === null ? '—' : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`}
                        </td>
                        <td className="px-5 py-2.5">
                          <DsBadge
                            tone={
                              record.status === 'Presente'
                                ? 'success'
                                : record.status === 'Atraso'
                                  ? 'warning'
                                  : record.status === 'Férias'
                                    ? 'info'
                                    : 'danger'
                            }
                            dot
                          >
                            {record.status}
                          </DsBadge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </DsCard>
      )}

      {tab === 'ausencias' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <DsStatCard label="Direito anual" value={`${balance.entitlement} dias`} icon={CalendarDays} tone="info" hint={`política em ${new Date().getFullYear()}`} />
            <DsStatCard label="Aprovados" value={`${balance.approved} dias`} icon={Check} tone="success" hint="férias gozadas/pedidas" />
            <DsStatCard label="Pendentes" value={`${balance.pending} dias`} icon={Clock} tone="warning" hint="a aguardar decisão" />
            <DsStatCard label="Disponíveis" value={`${balance.available} dias`} icon={Wallet} tone="brand" hint="saldo de férias" />
          </div>

          <DsCard>
            <DsCardHeader className="border-b border-ds-line-soft">
              <div>
                <DsCardTitle>Ausências</DsCardTitle>
                <DsCardDescription>Pedidos de férias e licenças registados.</DsCardDescription>
              </div>
            </DsCardHeader>
            {employeeLeave.length === 0 ? (
              <DsCardBody className="py-10 text-center text-ds-sm text-ds-muted">
                Sem pedidos de ausência.
              </DsCardBody>
            ) : (
              <ul className="divide-y divide-ds-line-soft">
                {employeeLeave.map((request) => (
                  <li key={request.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-[220px]">
                      <p className="text-ds-label font-semibold text-ds-ink">
                        {request.type} · {formatDateRange(request.startDate, request.endDate)}
                      </p>
                      <p className="text-ds-xs text-ds-muted">
                        {request.days} dia(s) · {request.workingDays} úteis
                        {request.decisionNote ? ` · ${request.decisionNote}` : ''}
                      </p>
                    </div>
                    <DsBadge
                      tone={
                        request.status === 'Aprovada'
                          ? 'success'
                          : request.status === 'Pendente'
                            ? 'warning'
                            : 'danger'
                      }
                      dot
                    >
                      {request.status}
                    </DsBadge>
                  </li>
                ))}
              </ul>
            )}
          </DsCard>
        </div>
      )}

      {tab === 'remuneracao' && (
        <DsCard>
          <DsCardHeader className="border-b border-ds-line-soft">
            <div>
              <DsCardTitle>Remuneração</DsCardTitle>
              <DsCardDescription>Histórico de lançamentos da folha por período.</DsCardDescription>
            </div>
            <DsBadge tone="info">
              <Banknote className="h-3 w-3" /> AOA
            </DsBadge>
          </DsCardHeader>
          {employeePayroll.length === 0 ? (
            <DsCardBody className="py-10 text-center text-ds-sm text-ds-muted">
              Ainda não existe folha para este colaborador.
            </DsCardBody>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left" aria-label="Histórico remuneratório">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro text-ds-muted">
                  <tr>
                    <th scope="col" className="px-5 py-2.5 font-bold">Período</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-bold">Base</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-bold">Extra</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-bold">Descontos</th>
                    <th scope="col" className="px-5 py-2.5 text-right font-bold">Líquido</th>
                    <th scope="col" className="px-5 py-2.5 font-bold">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {employeePayroll.map((entry) => (
                    <tr key={entry.id} className="border-b border-ds-line-soft last:border-b-0">
                      <td className="px-5 py-2.5 text-ds-sm font-semibold text-ds-ink tabular-nums">{entry.period}</td>
                      <td className="px-5 py-2.5 text-right text-ds-sm text-ds-muted tabular-nums">{formatMoney(entry.salary)}</td>
                      <td className="px-5 py-2.5 text-right text-ds-sm text-ds-muted tabular-nums">{formatMoney(entry.overtime)}</td>
                      <td className="px-5 py-2.5 text-right text-ds-sm text-ds-muted tabular-nums">
                        {formatMoney(entry.deductions + entry.absenceDeductions)}
                      </td>
                      <td className="px-5 py-2.5 text-right text-ds-label font-bold text-ds-ink tabular-nums">{formatMoney(payrollNet(entry))}</td>
                      <td className="px-5 py-2.5">
                        <DsBadge tone={PAYROLL_TONE[entry.status]} dot>{entry.status}</DsBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <DsCardFooter className="bg-ds-surface-muted text-ds-xs text-ds-subtle">
            <span className="flex items-center gap-1.5">
              <History className="h-3.5 w-3.5" />
              Lançamentos pagos e fechados preservam os valores históricos.
            </span>
          </DsCardFooter>
        </DsCard>
      )}
    </div>
  );
}

type EmployeesView = 'list' | 'choice' | 'ocr' | 'form' | 'profile';

interface EmployeesProps {
  initialView?: 'list' | 'choice' | 'form';
  onNavigate?: (tab: string) => void;
}

export default function Employees({ initialView = 'list', onNavigate }: EmployeesProps) {
  const { employees, payroll, departments, addEmployee, updateEmployee, deleteEmployee } = useHr();
  const [view, setView] = useState<EmployeesView>(initialView);
  const [origin, setOrigin] = useState<'list' | 'profile'>('list');
  const [editing, setEditing] = useState<Employee | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [nameSort, setNameSort] = useState<'none' | 'az' | 'za'>('none');
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [inviteTarget, setInviteTarget] = useState<Employee | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [ocrPrefill, setOcrPrefill] = useState<OcrPrefill | null>(null);
  const [bulkDialog, setBulkDialog] = useState<'ativar' | 'desativar' | 'departamento' | 'eliminar' | null>(null);
  const [bulkDepartment, setBulkDepartment] = useState('');

  const selected = employees.find((employee) => employee.id === selectedId) ?? null;
  const selectedPayroll = selected
    ? payroll.find((entry) => entry.employeeId === selected.id && entry.period === CURRENT_PERIOD) ??
      payroll.find((entry) => entry.employeeId === selected.id) ??
      null
    : null;

  const visibleEmployees = useMemo(() => {
    const query = search.trim().toLowerCase();

    const filtered = employees.filter((employee) => {
      const matchesQuery =
        !query ||
        employee.name.toLowerCase().includes(query) ||
        employee.email.toLowerCase().includes(query) ||
        employee.role.toLowerCase().includes(query);
      const matchesDepartment = !departmentFilter || employee.department === departmentFilter;
      const matchesStatus = !statusFilter || employee.status === statusFilter;

      return matchesQuery && matchesDepartment && matchesStatus;
    });

    if (nameSort === 'none') return filtered;
    return [...filtered].sort((a, b) =>
      nameSort === 'az'
        ? a.name.localeCompare(b.name, 'pt', { sensitivity: 'base' })
        : b.name.localeCompare(a.name, 'pt', { sensitivity: 'base' }),
    );
  }, [employees, search, departmentFilter, statusFilter, nameSort]);

  const selection = useTableSelection(visibleEmployees, (employee) => employee.id);

  const departmentOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...departments.map((department) => department.name),
          ...employees.map((employee) => employee.department),
        ])
      ).filter(Boolean),
    [departments, employees]
  );

  const stats = useMemo(() => {
    const total = employees.length;
    const active = employees.filter((employee) => employee.status === 'Ativo').length;
    const payrollTotal = employees.reduce((sum, employee) => sum + employee.salary, 0);
    const avg = total > 0 ? Math.round(payrollTotal / total) : 0;
    const map = new Map<string, { name: string; count: number; total: number }>();
    employees.forEach((employee) => {
      const key = employee.department || 'Sem departamento';
      const current = map.get(key) ?? { name: key, count: 0, total: 0 };
      current.count += 1;
      current.total += employee.salary;
      map.set(key, current);
    });
    const byDept = Array.from(map.values()).sort(
      (a, b) => b.total - a.total || a.name.localeCompare(b.name)
    );
    const byHeadcount = [...byDept].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name)
    );
    return { total, active, inactive: total - active, payrollTotal, avg, byDept, byHeadcount };
  }, [employees]);

  const now = new Date();
  const rawTodayLabel = `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]}`;
  const todayLabel = rawTodayLabel.charAt(0).toUpperCase() + rawTodayLabel.slice(1);
  const largestDept = stats.byHeadcount[0];
  const lead =
    stats.total === 0
      ? 'Ainda não há colaboradores no quadro. Cria o primeiro funcionário para começar.'
      : `${plural(stats.total, 'colaborador', 'colaboradores')} no quadro: ${stats.active} ${
          stats.active === 1 ? 'ativo' : 'ativos'
        } e ${stats.inactive} ${stats.inactive === 1 ? 'inativo' : 'inativos'}.${
          largestDept
            ? ` ${largestDept.name} é o maior departamento, com ${plural(largestDept.count, 'pessoa', 'pessoas')}.`
            : ''
        }`;
  const deptColor = (name: string, index: number) =>
    DEPT_COLORS[name] ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length];

  const openBulkDepartment = () => {
    setBulkDepartment(departments[0]?.name ?? '');
    setBulkDialog('departamento');
  };

  const confirmBulk = () => {
    if (!bulkDialog) return;
    const targets = selection.selectedItems;
    if (targets.length === 0) {
      setBulkDialog(null);
      return;
    }

    if (bulkDialog === 'eliminar') {
      let okCount = 0;
      let firstError = '';
      targets.forEach((employee) => {
        const result = deleteEmployee(employee.id);
        if (result.ok) {
          okCount += 1;
          void deleteImage(employee.photoUrl);
        } else if (!firstError) {
          firstError = result.error ?? 'Não foi possível eliminar o funcionário.';
        }
      });
      toast(
        okCount === targets.length
          ? `${okCount} funcionário(s) eliminado(s).`
          : `${okCount} de ${targets.length} eliminado(s). ${firstError}`
      );
    } else if (bulkDialog === 'departamento') {
      if (!bulkDepartment) {
        toast('Escolha um departamento.');
        return;
      }
      let okCount = 0;
      let firstError = '';
      targets.forEach((employee) => {
        const result = updateEmployee(employee.id, {
          ...employeeToDraft(employee),
          department: bulkDepartment,
        });
        if (result.ok) okCount += 1;
        else if (!firstError) firstError = result.error ?? '';
      });
      toast(
        okCount === targets.length
          ? `Departamento atualizado em ${okCount} funcionário(s).`
          : `${okCount} de ${targets.length} atualizado(s). ${firstError}`
      );
    } else {
      const status = bulkDialog === 'ativar' ? 'Ativo' : 'Inativo';
      let okCount = 0;
      let firstError = '';
      targets.forEach((employee) => {
        if (employee.status === status) return;
        const result = updateEmployee(employee.id, { ...employeeToDraft(employee), status });
        if (result.ok) okCount += 1;
        else if (!firstError) firstError = result.error ?? '';
      });
      toast(
        okCount === 0
          ? 'Nenhum funcionário mudou de estado.'
          : `${okCount} funcionário(s) ${status === 'Ativo' ? 'ativado(s)' : 'desativado(s)'}.${firstError ? ` ${firstError}` : ''}`
      );
    }

    selection.clear();
    setBulkDialog(null);
  };

  const openCreate = () => {
    setOrigin('list');
    setEditing(null);
    setOcrPrefill(null);
    setView('choice');
    window.scrollTo({ top: 0 });
  };

  const startManual = () => {
    setOcrPrefill(null);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const startOcr = () => {
    setOcrPrefill(null);
    setView('ocr');
    window.scrollTo({ top: 0 });
  };

  const backToChoice = () => {
    setView('choice');
    window.scrollTo({ top: 0 });
  };

  const handleOcrExtracted = (result: BiExtractionResult) => {
    setOrigin('list');
    setEditing(null);
    setOcrPrefill(prefillFromBiResult(result));
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openEdit = (employee: Employee) => {
    setOrigin(view === 'profile' ? 'profile' : 'list');
    setEditing(employee);
    setOcrPrefill(null);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openProfile = (employee: Employee) => {
    setSelectedId(employee.id);
    setView('profile');
    window.scrollTo({ top: 0 });
  };

  const closeForm = () => {
    setEditing(null);
    setOcrPrefill(null);
    setView(origin === 'profile' && selectedId !== null ? 'profile' : 'list');
  };

  const closeProfile = () => {
    setSelectedId(null);
    setView('list');
    window.scrollTo({ top: 0 });
  };

  const saveEmployee = (values: FormValues) => {
    const draft: EmployeeDraft = {
      name: values.name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
      nif: values.nif.trim().toUpperCase(),
      niss: values.niss.trim() || undefined,
      birthDate: values.birthDate,
      gender: values.gender || undefined,
      maritalStatus: values.maritalStatus || undefined,
      nationality: values.nationality.trim() || undefined,
      birthPlace: values.birthPlace.trim() || undefined,
      documentType: values.documentType || undefined,
      documentNumber: values.documentNumber.trim() || undefined,
      documentIssuedAt: values.documentIssuedAt || undefined,
      documentExpiresAt: values.documentExpiresAt || undefined,
      address: values.address.trim() || undefined,
      educationLevel: values.educationLevel || undefined,
      department: values.department,
      role: values.role.trim(),
      professionalCategory: values.professionalCategory.trim() || undefined,
      workCenter: values.workCenter.trim() || undefined,
      professionalSituation: values.professionalSituation || undefined,
      contractEndDate: values.contractEndDate || undefined,
      dailyHours: Number(values.dailyHours) || undefined,
      weeklyHours: Number(values.weeklyHours) || undefined,
      salary: parseMoney(values.salary),
      // O subsídio fixo legado foi unificado na lista de subsídios mensais.
      allowance: undefined,
      bonus: parseMoney(values.bonus) || undefined,
      extraAllowances: values.extraAllowances
        .filter((item) => item.label.trim() && parseMoney(item.amount) > 0)
        .map((item) => ({ id: item.id, label: item.label.trim(), amount: parseMoney(item.amount) })),
      emergencyContactRelation: values.emergencyContactRelation.trim() || undefined,
      emergencyContactPhone: values.emergencyContactPhone.trim() || undefined,
      iban: values.iban.trim() || undefined,
      joinDate: values.joinDate,
      contract: values.contract,
      notes: values.notes.trim(),
      photoUrl: values.photoUrl || undefined,
      status: values.active ? 'Ativo' : 'Inativo',
    };

    const result = editing ? updateEmployee(editing.id, draft) : addEmployee(draft);

    if (!result.ok) {
      toast(result.error ?? 'Não foi possível guardar o funcionário.');
      return;
    }

    // Foto substituída: liberta o ficheiro antigo.
    if (editing?.photoUrl && editing.photoUrl !== draft.photoUrl) {
      void deleteImage(editing.photoUrl);
    }

    toast(
      editing
        ? 'Funcionário atualizado. Lançamentos em aberto foram sincronizados.'
        : 'Funcionário criado e adicionado à folha do período atual.'
    );

    setEditing(null);
    setOcrPrefill(null);
    setView(origin === 'profile' && selectedId !== null ? 'profile' : 'list');
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const result = deleteEmployee(deleteTarget.id);
    toast(
      result.ok
        ? `${deleteTarget.name} foi eliminado, incluindo registos de ponto, licenças e folha.`
        : result.error ?? 'Não foi possível eliminar o funcionário.'
    );
    if (result.ok) {
      void deleteImage(deleteTarget.photoUrl);
    }
    setDeleteTarget(null);
    if (result.ok && view === 'profile') {
      setSelectedId(null);
      setView('list');
    }
  };

  const clearFilters = () => {
    setSearch('');
    setDepartmentFilter('');
    setStatusFilter('');
  };

  useListShortcuts({
    searchId: 'employees-search',
    onNew: openCreate,
    enabled: view === 'list' && deleteTarget === null && inviteTarget === null && bulkDialog === null,
  });

  const exportVisible = async () => {
    if (visibleEmployees.length === 0) {
      toast('Não há funcionários para exportar.');
      return;
    }

    try {
      const saved = await exportExcel({
        filename: `kima-mapa-caracterizacao-${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheetName: 'Mapa de caracterização',
        rows: visibleEmployees,
        columns: [
          { header: 'Nº colaborador', width: 14, value: (employee) => employee.employeeNumber },
          { header: 'Nome', width: 28, value: (employee) => employee.name },
          { header: 'NIF', width: 12, value: (employee) => employee.nif },
          { header: 'NISS', width: 12, value: (employee) => employee.niss },
          { header: 'Data de nascimento', width: 12, value: (employee) => employee.birthDate },
          { header: 'Género', width: 12, value: (employee) => employee.gender },
          { header: 'Estado civil', width: 14, value: (employee) => employee.maritalStatus },
          { header: 'Nacionalidade', width: 14, value: (employee) => employee.nationality },
          { header: 'Naturalidade', width: 16, value: (employee) => employee.birthPlace },
          { header: 'Tipo de documento', width: 18, value: (employee) => employee.documentType },
          { header: 'Nº documento', width: 18, value: (employee) => employee.documentNumber },
          { header: 'Emissão', width: 12, value: (employee) => employee.documentIssuedAt },
          { header: 'Validade', width: 12, value: (employee) => employee.documentExpiresAt },
          { header: 'Morada', width: 30, value: (employee) => employee.address },
          { header: 'E-mail', width: 26, value: (employee) => employee.email },
          { header: 'Telefone', width: 16, value: (employee) => employee.phone },
          { header: 'Departamento', width: 18, value: (employee) => employee.department },
          { header: 'Cargo', width: 22, value: (employee) => employee.role },
          { header: 'Categoria profissional', width: 20, value: (employee) => employee.professionalCategory },
          { header: 'Centro de trabalho', width: 20, value: (employee) => employee.workCenter },
          { header: 'Situação profissional', width: 18, value: (employee) => employee.professionalSituation },
          { header: 'Admissão', width: 12, value: (employee) => employee.joinDate },
          { header: 'Contrato', width: 14, value: (employee) => employee.contract },
          { header: 'Fim do contrato', width: 12, value: (employee) => employee.contractEndDate },
          { header: 'Horas diárias', width: 12, value: (employee) => employee.dailyHours },
          { header: 'Horas semanais', width: 12, value: (employee) => employee.weeklyHours },
          { header: 'Habilitações', width: 18, value: (employee) => employee.educationLevel },
          { header: 'Salário base (AOA)', width: 16, value: (employee) => employee.salary },
          { header: 'Subsídio (AOA)', width: 16, value: (employee) => employee.allowance },
          { header: 'Bónus (AOA)', width: 16, value: (employee) => employee.bonus },
          { header: 'Estado', width: 12, value: (employee) => employee.status },
          { header: 'Parentesco', width: 14, value: (employee) => employee.emergencyContactRelation },
          { header: 'Tel. emergência', width: 16, value: (employee) => employee.emergencyContactPhone },
          { header: 'IBAN', width: 28, value: (employee) => employee.iban },
        ],
      });

      if (saved) {
        toast(`Mapa de caracterização exportado (${visibleEmployees.length} colaborador(es)).`);
      }
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : 'Não foi possível exportar o mapa de caracterização.'
      );
    }
  };

  const deleteDialog = (
    <DsDialog
      open={deleteTarget !== null}
      title="Eliminar funcionário"
      onClose={() => setDeleteTarget(null)}
      description={
        <>
          Tem a certeza de que quer eliminar <strong className="text-ds-ink">{deleteTarget?.name}</strong>? O
          lançamento associado na folha de pagamento também será removido. Esta ação não pode ser desfeita.
        </>
      }
      footer={
        <>
          <DsButton variant="secondary" size="md" onClick={() => setDeleteTarget(null)}>
            Cancelar
          </DsButton>
          <DsButton variant="danger" size="md" onClick={confirmDelete}>
            Eliminar
          </DsButton>
        </>
      }
    />
  );


  if (view === 'choice') {
    return (
      <EmployeeCreateChoice
        onManual={startManual}
        onOcr={startOcr}
        onBack={() => setView('list')}
      />
    );
  }

  if (view === 'ocr') {
    return (
      <EmployeeOcrScreen
        onBack={backToChoice}
        onManual={startManual}
        onExtracted={handleOcrExtracted}
      />
    );
  }

  if (view === 'form') {
    return (
      <EmployeeForm
        employee={editing}
        initialValues={ocrPrefill?.values}
        ocrConfidence={ocrPrefill?.confidence}
        onSubmit={saveEmployee}
        onCancel={closeForm}
      />
    );
  }

  if (view === 'profile' && selected) {
    return (
      <>
        <EmployeeProfile
          employee={selected}
          payrollEntry={selectedPayroll}
          onBack={closeProfile}
          onEdit={() => openEdit(selected)}
          onDelete={() => setDeleteTarget(selected)}
          onInvite={() => setInviteTarget(selected)}
        />
        {deleteDialog}
        <EmployeeInviteDialog
          open={inviteTarget !== null}
          employee={inviteTarget}
          onClose={() => setInviteTarget(null)}
        />
      </>
    );
  }

  return (
    <>
      <div className="emp-page">
        <div className="wrap">
          {/* Hero */}
          <section className="hero" aria-labelledby="emp-hero-title">
            <div className="hero-grid">
              <div className="hero-left">
                <p className="date">
                  <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9 11l3 3L22 4" />
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                  </svg>
                  {todayLabel}
                </p>
                <h1 id="emp-hero-title">Funcionários</h1>
                <p className="lead">{lead}</p>
                <div className="hero-actions">
                  <button type="button" className="btn-primary" onClick={openCreate}>
                    <Plus className="ic" />
                    Novo funcionário
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => setImportOpen(true)}>
                    <FileUp className="ic" />
                    Importar
                  </button>
                  <button type="button" className="btn-ghost" onClick={exportVisible}>
                    <Download className="ic" />
                    Mapa de caracterização
                  </button>
                </div>
              </div>

              <div className="queue" aria-label="Quadro da empresa">
                <div className="queue-head">
                  <span className="queue-title">Quadro da empresa</span>
                  <span className="live">
                    <i />
                    Em direto
                  </span>
                </div>
                <div className="queue-total">
                  <b>{stats.total}</b>
                  <span>
                    {stats.total === 1 ? 'colaborador no quadro' : 'colaboradores no quadro'}
                  </span>
                </div>
                {stats.total > 0 && (
                  <div className="queue-bar" aria-hidden="true">
                    {stats.byHeadcount.map((department, index) => (
                      <i
                        key={department.name}
                        style={{
                          width: `${(department.count / stats.total) * 100}%`,
                          background: deptColor(department.name, index),
                        }}
                      />
                    ))}
                  </div>
                )}
                <div className="queue-foot">
                  {stats.byHeadcount.map((department, index) => (
                    <span key={department.name}>
                      <i style={{ background: deptColor(department.name, index) }} />
                      {department.name} {department.count}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Resumo */}
          <section className="summary" aria-label="Resumo do quadro">
            <div className="stat">
              <div className="stat-ico tint-brand">
                <Users className="ic" />
              </div>
              <div className="stat-txt">
                <p className="label">Funcionários</p>
                <p className="value">{stats.total}</p>
                <p className="hint">no quadro da empresa</p>
              </div>
            </div>
            <div className="stat">
              <div className="stat-ico tint-mint">
                <UserCheck className="ic" />
              </div>
              <div className="stat-txt">
                <p className="label">Ativos</p>
                <p className="value">{stats.active}</p>
                <p className="hint">a trabalhar atualmente</p>
              </div>
            </div>
            <div className="stat">
              <div className="stat-ico tint-amber">
                <UserX className="ic" />
              </div>
              <div className="stat-txt">
                <p className="label">Inativos</p>
                <p className="value">{stats.inactive}</p>
                <p className="hint">fora das listas operacionais</p>
              </div>
            </div>
            <div className="stat">
              <div className="stat-ico tint-info">
                <Banknote className="ic" />
              </div>
              <div className="stat-txt">
                <p className="label">Salário médio</p>
                <p className="value">
                  {formatMoney(stats.avg)} <span className="unit">AOA</span>
                </p>
                <p className="hint">base mensal por pessoa</p>
              </div>
            </div>
          </section>

          {/* Diretório */}
          <section
            className="card"
            id="emp-dir"
            aria-labelledby="emp-dir-title"
            style={{ animation: 'emp-rise .5s cubic-bezier(.2,.7,.2,1) .42s both' }}
          >
            <div className="card-head">
              <div>
                <h2 className="card-title" id="emp-dir-title">
                  Diretório de colaboradores
                </h2>
                <p className="card-sub">Seleciona uma linha para abrir a ficha. Usa / para buscar.</p>
              </div>
            </div>

            <div className="toolbar">
              <label className="srch">
                <Search className="ic" aria-hidden="true" />
                <input
                  id="employees-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar por nome, e-mail ou cargo… ( / )"
                  aria-label="Buscar funcionários"
                />
              </label>
              <select
                className="select"
                value={departmentFilter}
                onChange={(event) => setDepartmentFilter(event.target.value)}
                aria-label="Filtrar por departamento"
              >
                <option value="">Todos os departamentos</option>
                {departmentOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                aria-label="Filtrar por estado"
              >
                <option value="">Todos os estados</option>
                <option value="Ativo">Ativo</option>
                <option value="Inativo">Inativo</option>
              </select>
              <select
                className="select"
                value={nameSort}
                onChange={(event) => setNameSort(event.target.value as 'none' | 'az' | 'za')}
                aria-label="Ordenar por nome"
              >
                <option value="none">Ordem atual</option>
                <option value="az">Nome (A–Z)</option>
                <option value="za">Nome (Z–A)</option>
              </select>
              <span className="tbl-count">
                {visibleEmployees.length}{' '}
                {visibleEmployees.length === 1 ? 'funcionário' : 'funcionários'}
              </span>
            </div>

            {selection.count > 0 && (
              <div className="bulk-wrap">
                <DsBulkBar count={selection.count} onClear={selection.clear}>
                  <DsButton variant="secondary" size="sm" onClick={() => setBulkDialog('ativar')}>
                    <Check className="h-3.5 w-3.5" />
                    Ativar
                  </DsButton>
                  <DsButton variant="secondary" size="sm" onClick={() => setBulkDialog('desativar')}>
                    Desativar
                  </DsButton>
                  <DsButton variant="secondary" size="sm" onClick={openBulkDepartment}>
                    <Building2 className="h-3.5 w-3.5" />
                    Mudar departamento
                  </DsButton>
                  <DsButton variant="danger" size="sm" onClick={() => setBulkDialog('eliminar')}>
                    <Trash2 className="h-3.5 w-3.5" />
                    Eliminar
                  </DsButton>
                </DsBulkBar>
              </div>
            )}

            {visibleEmployees.length > 0 ? (
              <>
                <div className="tbl-wrap">
                  <table className="tbl" aria-label="Lista de funcionários">
                    <thead>
                      <tr>
                        <th scope="col" style={{ width: 44 }}>
                          <DsCheckbox
                            checked={selection.allSelected}
                            indeterminate={selection.someSelected}
                            onChange={selection.toggleAll}
                            ariaLabel="Selecionar todos os funcionários"
                            className="emp-check"
                          />
                        </th>
                        <th scope="col">Colaborador</th>
                        <th scope="col">Departamento</th>
                        <th scope="col">Cargo</th>
                        <th scope="col" className="r">
                          Salário base
                        </th>
                        <th scope="col">Estado</th>
                        <th scope="col">Admissão</th>
                        <th scope="col" className="r">
                          Ações
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleEmployees.map((employee) => (
                        <tr
                          key={employee.id}
                          onClick={() => openProfile(employee)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              openProfile(employee);
                            }
                          }}
                          tabIndex={0}
                          aria-label={`Abrir ficha de ${employee.name}`}
                        >
                          <td onClick={(event) => event.stopPropagation()}>
                            <DsCheckbox
                              checked={selection.selectedIds.has(employee.id)}
                              onChange={() => selection.toggle(employee.id)}
                              ariaLabel={`Selecionar ${employee.name}`}
                              className="emp-check"
                            />
                          </td>
                          <td>
                            <div className="who">
                              <EmpAvatar
                                name={employee.name}
                                src={mediaSrc(employee.photoUrl)}
                              />
                              <div className="min-w-0">
                                <strong>{employee.name}</strong>
                                <span>{employee.email}</span>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span
                              className={`dept ${
                                DEPT_TONES[employee.department] ??
                                hashTone(employee.department || 'x', [
                                  'd-brand',
                                  'd-mint',
                                  'd-amber',
                                  'd-indigo',
                                ])
                              }`}
                            >
                              {employee.department}
                            </span>
                          </td>
                          <td className="role">{employee.role}</td>
                          <td className="r money num">
                            {formatMoney(employee.salary)} <span className="unit">AOA</span>
                          </td>
                          <td>
                            <span
                              className={`status${employee.status === 'Ativo' ? '' : ' off'}`}
                            >
                              <i />
                              {employee.status}
                            </span>
                          </td>
                          <td className="since num">{formatDateShort(employee.joinDate)}</td>
                          <td>
                            <div
                              className="row-actions"
                              onClick={(event) => event.stopPropagation()}
                              onKeyDown={(event) => event.stopPropagation()}
                            >
                              <button
                                type="button"
                                className="ico-act"
                                onClick={() => setInviteTarget(employee)}
                                aria-label={`Convidar ${employee.name} para o portal`}
                                title="Portal do colaborador"
                              >
                                <UserPlus className="ic" />
                              </button>
                              <button
                                type="button"
                                className="ico-act"
                                onClick={() => openEdit(employee)}
                                aria-label={`Editar ${employee.name}`}
                                title="Editar"
                              >
                                <Pencil className="ic" />
                              </button>
                              <button
                                type="button"
                                className="ico-act danger"
                                onClick={() => setDeleteTarget(employee)}
                                aria-label={`Eliminar ${employee.name}`}
                                title="Eliminar"
                              >
                                <Trash2 className="ic" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Cartões para ecrãs pequenos. */}
                <div className="m-cards" aria-label="Lista de funcionários">
                  {visibleEmployees.map((employee) => (
                    <div key={employee.id} className="m-item">
                      <div className="m-top">
                        <EmpAvatar name={employee.name} src={mediaSrc(employee.photoUrl)} />
                        <div className="m-id">
                          <div className="m-name">
                            <strong>{employee.name}</strong>
                            <span
                              className={`dept ${
                                DEPT_TONES[employee.department] ??
                                hashTone(employee.department || 'x', [
                                  'd-brand',
                                  'd-mint',
                                  'd-amber',
                                  'd-indigo',
                                ])
                              }`}
                            >
                              {employee.department}
                            </span>
                          </div>
                          <p className="m-meta">
                            {employee.role} · {formatMoney(employee.salary)} AOA
                          </p>
                        </div>
                        <span className={`status${employee.status === 'Ativo' ? '' : ' off'}`}>
                          <i />
                          {employee.status}
                        </span>
                      </div>
                      <div className="m-acts">
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={() => openProfile(employee)}
                        >
                          Ver ficha
                        </button>
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={() => openEdit(employee)}
                        >
                          <Pencil className="ic" />
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={() => setDeleteTarget(employee)}
                        >
                          <Trash2 className="ic" />
                          Eliminar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="tbl-foot">
                  <span>
                    Mostrando 1–{visibleEmployees.length} de {visibleEmployees.length}
                  </span>
                  <div className="pager">
                    <button type="button" className="pg" disabled aria-label="Página anterior">
                      ‹
                    </button>
                    <button type="button" className="pg" aria-current="page">
                      1
                    </button>
                    <button type="button" className="pg" disabled aria-label="Página seguinte">
                      ›
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="emp-empty">
                <span className="emp-empty-ico">
                  <Users className="ic" />
                </span>
                <h3>Nenhum funcionário encontrado</h3>
                <p>Ajuste os filtros ou crie um novo funcionário.</p>
                <div className="emp-empty-acts">
                  <button type="button" className="btn-line sm" onClick={clearFilters}>
                    Limpar filtros
                  </button>
                  <button type="button" className="btn-line sm" onClick={openCreate}>
                    <Plus className="ic" />
                    Novo funcionário
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Por departamento + ações */}
          <div className="row-2 start sections-rise">
            <section className="card" aria-labelledby="emp-dep-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="emp-dep-title">
                    Por departamento
                  </h2>
                  <p className="card-sub">Pessoas e massa salarial base por equipa</p>
                </div>
                {onNavigate && (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => onNavigate('departments')}
                  >
                    Gerir departamentos
                  </button>
                )}
              </div>
              <div className="card-body">
                {stats.byDept.length === 0 ? (
                  <p className="card-sub">Sem colaboradores para distribuir por departamento.</p>
                ) : (
                  stats.byDept.map((department) => (
                    <div className="dep" key={department.name}>
                      <div className="dep-top">
                        <span
                          className={`dept ${
                            DEPT_TONES[department.name] ??
                            hashTone(department.name, ['d-brand', 'd-mint', 'd-amber', 'd-indigo'])
                          }`}
                        >
                          {department.name}
                        </span>
                        <span className="dep-count">
                          {plural(department.count, 'pessoa', 'pessoas')}
                        </span>
                        <span className="dep-val num">{formatMoney(department.total)} AOA</span>
                      </div>
                      <div className="dep-bar">
                        <i
                          className={DEPT_BARS[department.name] ?? ''}
                          style={{
                            width: `${
                              stats.payrollTotal > 0
                                ? (department.total / stats.payrollTotal) * 100
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <div className="stack">
              <section className="card" aria-labelledby="emp-acoes-title">
                <div className="card-head">
                  <div>
                    <h2 className="card-title" id="emp-acoes-title">
                      Ações rápidas
                    </h2>
                    <p className="card-sub">O que costumas fazer nesta área</p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="actions">
                    <button type="button" className="action" onClick={openCreate}>
                      <span className="action-ico tint-brand">
                        <UserPlus className="ic" />
                      </span>
                      <span className="action-label">Novo funcionário</span>
                    </button>
                    <button type="button" className="action" onClick={() => setImportOpen(true)}>
                      <span className="action-ico tint-amber">
                        <FileUp className="ic" />
                      </span>
                      <span className="action-label">Importar lista</span>
                    </button>
                    <button type="button" className="action" onClick={exportVisible}>
                      <span className="action-ico tint-mint">
                        <Download className="ic" />
                      </span>
                      <span className="action-label">Mapa de caracterização</span>
                    </button>
                    <button
                      type="button"
                      className="action"
                      onClick={() => {
                        document
                          .getElementById('emp-dir')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        window.setTimeout(
                          () => document.getElementById('employees-search')?.focus(),
                          350
                        );
                      }}
                    >
                      <span className="action-ico tint-info">
                        <Send className="ic" />
                      </span>
                      <span className="action-label">Convidar para o portal</span>
                    </button>
                  </div>
                </div>
              </section>

              <div className="decision-note">
                <span className="dn-ico" aria-hidden="true">
                  <ShieldCheck className="ic" />
                </span>
                <div>
                  <strong>Ligado à folha e ao portal</strong>
                  <p>
                    Alterar o salário base ou o estado atualiza a folha do período atual. O convite
                    dá acesso ao portal do colaborador.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {deleteDialog}

      <DsBulkConfirmDialog
        open={bulkDialog === 'ativar' || bulkDialog === 'desativar'}
        title={bulkDialog === 'ativar' ? 'Ativar funcionários' : 'Desativar funcionários'}
        description={
          <>
            {bulkDialog === 'ativar'
              ? 'Tornar os funcionários selecionados ativos?'
              : 'Tornar os funcionários selecionados inativos? Mantêm o histórico, mas saem das listas operacionais.'}{' '}
            <strong className="text-ds-ink">{selection.count}</strong> selecionado(s).
          </>
        }
        confirmLabel={bulkDialog === 'ativar' ? 'Ativar' : 'Desativar'}
        tone="primary"
        onCancel={() => setBulkDialog(null)}
        onConfirm={confirmBulk}
      />

      <DsBulkConfirmDialog
        open={bulkDialog === 'eliminar'}
        title="Eliminar funcionários"
        description={
          <>
            Eliminar <strong className="text-ds-ink">{selection.count}</strong> funcionário(s),
            incluindo registos de ponto, licenças e folha? Funcionários com lançamentos pagos não são
            eliminados. Esta ação não pode ser desfeita.
          </>
        }
        confirmLabel="Eliminar"
        onCancel={() => setBulkDialog(null)}
        onConfirm={confirmBulk}
      />

      <DsDialog
        open={bulkDialog === 'departamento'}
        title="Mudar departamento"
        onClose={() => setBulkDialog(null)}
        description={
          <>
            Mover <strong className="text-ds-ink">{selection.count}</strong> funcionário(s) para o
            departamento escolhido.
          </>
        }
        footer={
          <>
            <DsButton variant="secondary" size="md" onClick={() => setBulkDialog(null)}>
              Cancelar
            </DsButton>
            <DsButton variant="primary" size="md" onClick={confirmBulk}>
              Aplicar
            </DsButton>
          </>
        }
      >
        <DsField label="Departamento" htmlFor="employee-bulk-department" required>
          <DsSelect
            id="employee-bulk-department"
            value={bulkDepartment}
            onChange={(event) => setBulkDepartment(event.target.value)}
            placeholder="Escolher departamento"
            options={departments.map((department) => ({
              value: department.name,
              label: department.name,
            }))}
          />
        </DsField>
      </DsDialog>

      <EmployeeInviteDialog
        open={inviteTarget !== null}
        employee={inviteTarget}
        onClose={() => setInviteTarget(null)}
      />

      <EmployeeImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
    </>
  );
}
