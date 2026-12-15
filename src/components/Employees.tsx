import { toast } from 'sonner';
import {useMemo, useRef, useState} from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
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
  Search,
  Trash2,
  UserPlus,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  CONTRACT_TYPES,
  DOCUMENT_TYPES,
  EDUCATION_LEVELS,
  GENDERS,
  MARITAL_STATUSES,
  PROVINCES,
  PROFESSIONAL_SITUATIONS,
  payrollNet,
} from '../mockData';
import { CURRENT_PERIOD } from '../mockData';
import type { Employee, PayrollEntry, PayrollStatus } from '../mockData';
import { exportExcel } from '../lib/excel';
import { MediaError, deleteImage, isOwnedMedia, mediaSrc, saveImage } from '../lib/media';
import { formatDateHuman, formatDateRange, formatDateShort, formatTenure } from '../lib/dates';
import { formatMoney, parseMoney } from '../lib/money';
import { cn } from '../lib/utils';
import { useHr } from '../store/hr';
import type { EmployeeDraft } from '../store/hr';
import { EmployeeInviteDialog } from './EmployeeInviteDialog';
import { EmployeeImportDialog } from './EmployeeImportDialog';
import {
  DsAvatar,
  DsBadge,
  DsButton,
  DsCard,
  DsCardBody,
  DsCardDescription,
  DsCardFooter,
  DsCardHeader,
  DsCardTitle,
  DsDialog,
  DsField,
  DsInput,
  DsPageHeader,
  DsSegmented,
  DsSelect,
  DsStatCard,
  DsSwitch,
  DsTextarea,
} from './ds';

interface FormValues {
  name: string;
  email: string;
  phone: string;
  nif: string;
  niss: string;
  location: string;
  birthDate: string;
  gender: Employee['gender'] | '';
  maritalStatus: Employee['maritalStatus'] | '';
  nationality: string;
  birthPlace: string;
  documentType: Employee['documentType'] | '';
  documentNumber: string;
  documentIssuedAt: string;
  documentExpiresAt: string;
  workVisaNumber: string;
  workVisaExpiresAt: string;
  province: string;
  municipality: string;
  address: string;
  educationLevel: Employee['educationLevel'] | '';
  educationCourse: string;
  educationInstitution: string;
  educationCompletionYear: string;
  department: string;
  role: string;
  profession: string;
  professionalCategory: string;
  workCenter: string;
  professionalSituation: Employee['professionalSituation'] | '';
  joinDate: string;
  contract: Employee['contract'];
  contractEndDate: string;
  dailyHours: string;
  weeklyHours: string;
  salary: string;
  emergencyContactName: string;
  emergencyContactRelation: string;
  emergencyContactPhone: string;
  iban: string;
  dependents: string;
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
  location: employee?.location ?? '',
  birthDate: employee?.birthDate ?? '',
  gender: employee?.gender ?? '',
  maritalStatus: employee?.maritalStatus ?? '',
  nationality: employee?.nationality ?? 'Angolana',
  birthPlace: employee?.birthPlace ?? '',
  documentType: employee?.documentType ?? 'Bilhete de Identidade',
  documentNumber: employee?.documentNumber ?? '',
  documentIssuedAt: employee?.documentIssuedAt ?? '',
  documentExpiresAt: employee?.documentExpiresAt ?? '',
  workVisaNumber: employee?.workVisaNumber ?? '',
  workVisaExpiresAt: employee?.workVisaExpiresAt ?? '',
  province: employee?.province ?? '',
  municipality: employee?.municipality ?? '',
  address: employee?.address ?? '',
  educationLevel: employee?.educationLevel ?? '',
  educationCourse: employee?.educationCourse ?? '',
  educationInstitution: employee?.educationInstitution ?? '',
  educationCompletionYear: employee?.educationCompletionYear ?? '',
  department: employee?.department ?? '',
  role: employee?.role ?? '',
  profession: employee?.profession ?? '',
  professionalCategory: employee?.professionalCategory ?? '',
  workCenter: employee?.workCenter ?? '',
  professionalSituation: employee?.professionalSituation ?? 'Ativo',
  joinDate: employee?.joinDate ?? new Date().toISOString().slice(0, 10),
  contract: employee?.contract ?? 'Efetivo',
  contractEndDate: employee?.contractEndDate ?? '',
  dailyHours: employee?.dailyHours !== undefined ? String(employee.dailyHours) : '8',
  weeklyHours: employee?.weeklyHours !== undefined ? String(employee.weeklyHours) : '40',
  salary: employee ? formatMoney(employee.salary) : '',
  emergencyContactName: employee?.emergencyContactName ?? '',
  emergencyContactRelation: employee?.emergencyContactRelation ?? '',
  emergencyContactPhone: employee?.emergencyContactPhone ?? '',
  iban: employee?.iban ?? '',
  dependents: employee?.dependents !== undefined ? String(employee.dependents) : '0',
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

const PAYROLL_TONE: Record<PayrollStatus, 'success' | 'warning' | 'info' | 'neutral' | 'brand'> = {
  Fechado: 'neutral',
  Pago: 'success',
  Aprovado: 'brand',
  'Em revisão': 'info',
  Rascunho: 'warning',
};

interface EmployeeFormProps {
  employee: Employee | null;
  onSubmit: (values: FormValues) => void;
  onCancel: () => void;
}

function EmployeeForm({ employee, onSubmit, onCancel }: EmployeeFormProps) {
  const { departments, roles } = useHr();
  const [values, setValues] = useState<FormValues>(() => toFormValues(employee));
  const [errors, setErrors] = useState<FormErrors>({});
  const photoInputRef = useRef<HTMLInputElement>(null);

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

  const requiresVisa =
    values.documentType === 'Passaporte' ||
    values.documentType === 'Cartão de Residente' ||
    (values.nationality.trim().length > 0 && !/^angol/i.test(values.nationality.trim()));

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
    if (requiresVisa) {
      if (!values.workVisaNumber.trim()) {
        next.workVisaNumber = 'Indique o n.º do visto de trabalho.';
      }
      if (!values.workVisaExpiresAt) {
        next.workVisaExpiresAt = 'Indique a validade do visto de trabalho.';
      }
    }
    if (!values.province) next.province = 'Selecione a província.';
    if (!values.municipality.trim()) next.municipality = 'Indique o município.';
    if (!values.address.trim()) next.address = 'Indique a morada completa.';
    if (!values.educationLevel) next.educationLevel = 'Selecione o nível académico.';
    if (!values.department) next.department = 'Selecione um departamento.';
    if (!values.role.trim()) next.role = 'Selecione o cargo.';
    if (!values.profession.trim()) next.profession = 'Indique a profissão.';
    if (!values.professionalCategory.trim()) {
      next.professionalCategory = 'Indique a categoria profissional.';
    }
    if (!values.workCenter.trim()) next.workCenter = 'Indique o centro de trabalho.';
    if (!values.professionalSituation) {
      next.professionalSituation = 'Selecione a situação profissional.';
    }
    if (!values.joinDate) next.joinDate = 'Indique a data de admissão.';
    if (values.contract !== 'Efetivo' && !values.contractEndDate) {
      next.contractEndDate = 'Indique o fim do contrato.';
    }
    const dailyHours = Number(values.dailyHours.replace(',', '.'));
    if (!Number.isFinite(dailyHours) || dailyHours <= 0 || dailyHours > 24) {
      next.dailyHours = 'Indique entre 1 e 24 horas diárias.';
    }
    const weeklyHours = Number(values.weeklyHours.replace(',', '.'));
    if (!Number.isFinite(weeklyHours) || weeklyHours <= 0 || weeklyHours > 168) {
      next.weeklyHours = 'Indique entre 1 e 168 horas semanais.';
    }
    if (parseMoney(values.salary) <= 0) next.salary = 'Indique o salário base mensal.';
    if (
      values.emergencyContactPhone.trim() &&
      !/^\d{9,15}$/.test(phoneDigits(values.emergencyContactPhone))
    ) {
      next.emergencyContactPhone = 'Indique um telefone com 9 a 15 dígitos.';
    }
    if (values.iban.trim() && values.iban.trim().length < 15) {
      next.iban = 'Indique um IBAN válido.';
    }
    const dependents = Number(values.dependents);
    if (!Number.isInteger(dependents) || dependents < 0) {
      next.dependents = 'Indique um número de dependentes válido.';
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

  const salary = parseMoney(values.salary);

  return (
    <DsCard>
      <form onSubmit={handleSubmit} noValidate>
        <DsCardBody className="space-y-6 pt-5">
          <section className="flex flex-wrap items-center gap-4">
            <DsAvatar name={values.name || 'Novo colaborador'} src={photoSrc} size="xl" />
            <div className="min-w-0">
              <p className="text-ds-label font-bold text-ds-ink">Foto do colaborador</p>
              <p className="mt-0.5 text-ds-xs text-ds-muted">
                PNG ou JPG, máx. 5 MB. A imagem é redimensionada automaticamente.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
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
                <DsButton
                  variant="secondary"
                  size="sm"
                  onClick={() => photoInputRef.current?.click()}
                >
                  <Camera className="h-3.5 w-3.5" />
                  Carregar foto
                </DsButton>
                <DsButton
                  variant="ghost"
                  size="sm"
                  disabled={!values.photoUrl}
                  onClick={handlePhotoRemove}
                  className="text-ds-danger-ink hover:bg-ds-danger-soft disabled:opacity-50"
                >
                  Remover
                </DsButton>
              </div>
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Dados pessoais</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Nome completo" htmlFor="employee-name" required error={errors.name} hint="Como aparecerá no diretório interno." className="md:col-span-2">
                <DsInput
                  id="employee-name"
                  value={values.name}
                  onChange={(event) => update('name', event.target.value)}
                  invalid={Boolean(errors.name)}
                  placeholder="Ex.: Joana Cardoso"
                  autoComplete="name"
                />
              </DsField>

              <DsField label="Data de nascimento" htmlFor="employee-birthDate" required error={errors.birthDate}>
                <DsInput
                  id="employee-birthDate"
                  type="date"
                  value={values.birthDate}
                  onChange={(event) => update('birthDate', event.target.value)}
                  invalid={Boolean(errors.birthDate)}
                />
              </DsField>

              <DsField label="Género" htmlFor="employee-gender" required error={errors.gender}>
                <DsSelect
                  id="employee-gender"
                  value={values.gender}
                  onChange={(event) => update('gender', event.target.value as FormValues['gender'])}
                  invalid={Boolean(errors.gender)}
                  placeholder="Selecionar género"
                  options={GENDERS.map((gender) => ({ value: gender, label: gender }))}
                />
              </DsField>

              <DsField label="Estado civil" htmlFor="employee-maritalStatus" required error={errors.maritalStatus}>
                <DsSelect
                  id="employee-maritalStatus"
                  value={values.maritalStatus}
                  onChange={(event) => update('maritalStatus', event.target.value as FormValues['maritalStatus'])}
                  invalid={Boolean(errors.maritalStatus)}
                  placeholder="Selecionar estado civil"
                  options={MARITAL_STATUSES.map((status) => ({ value: status, label: status }))}
                />
              </DsField>

              <DsField label="Nacionalidade" htmlFor="employee-nationality" required error={errors.nationality} hint="Ex.: Angolana, Portuguesa, Congolesa.">
                <DsInput
                  id="employee-nationality"
                  value={values.nationality}
                  onChange={(event) => update('nationality', event.target.value)}
                  invalid={Boolean(errors.nationality)}
                  placeholder="Angolana"
                />
              </DsField>

              <DsField label="Naturalidade" htmlFor="employee-birthPlace" optional hint="Província ou município de nascimento.">
                <DsInput
                  id="employee-birthPlace"
                  value={values.birthPlace}
                  onChange={(event) => update('birthPlace', event.target.value)}
                  placeholder="Ex.: Luanda"
                />
              </DsField>

              <DsField label="Localização" htmlFor="employee-location" optional hint="Cidade e país onde trabalha.">
                <DsInput
                  id="employee-location"
                  value={values.location}
                  onChange={(event) => update('location', event.target.value)}
                  placeholder="Luanda, Angola"
                />
              </DsField>

              <DsField label="E-mail" htmlFor="employee-email" optional error={errors.email} hint="Opcional se indicar telefone angolano. Usado para acesso e convites.">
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

              <DsField label="Telefone" htmlFor="employee-phone" optional error={errors.phone} hint="Telefone angolano. Obrigatório se não indicar e-mail.">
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
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Documentação e segurança social</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="NIF" htmlFor="employee-nif" required error={errors.nif} hint="Para cidadãos nacionais é o número do BI (ex.: 001234567LA012).">
                <DsInput
                  id="employee-nif"
                  value={values.nif}
                  onChange={(event) =>
                    update('nif', event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 14))
                  }
                  placeholder="Ex.: 004123456"
                  autoComplete="off"
                  invalid={Boolean(errors.nif)}
                />
              </DsField>

              <DsField label="NISS" htmlFor="employee-niss" required error={errors.niss} hint="Número de beneficiário da Segurança Social (INSS).">
                <DsInput
                  id="employee-niss"
                  inputMode="numeric"
                  value={values.niss}
                  onChange={(event) => update('niss', event.target.value.replace(/\D/g, '').slice(0, 11))}
                  placeholder="Ex.: 123456789"
                  invalid={Boolean(errors.niss)}
                />
              </DsField>

              <DsField label="Tipo de documento" htmlFor="employee-documentType" required error={errors.documentType}>
                <DsSelect
                  id="employee-documentType"
                  value={values.documentType}
                  onChange={(event) => update('documentType', event.target.value as FormValues['documentType'])}
                  invalid={Boolean(errors.documentType)}
                  placeholder="Selecionar documento"
                  options={DOCUMENT_TYPES.map((type) => ({ value: type, label: type }))}
                />
              </DsField>

              <DsField label="Número do documento" htmlFor="employee-documentNumber" required error={errors.documentNumber}>
                <DsInput
                  id="employee-documentNumber"
                  value={values.documentNumber}
                  onChange={(event) => update('documentNumber', event.target.value)}
                  invalid={Boolean(errors.documentNumber)}
                  placeholder="Ex.: 001234567LA012"
                />
              </DsField>

              <DsField label="Data de emissão" htmlFor="employee-documentIssuedAt" required error={errors.documentIssuedAt}>
                <DsInput
                  id="employee-documentIssuedAt"
                  type="date"
                  value={values.documentIssuedAt}
                  onChange={(event) => update('documentIssuedAt', event.target.value)}
                  invalid={Boolean(errors.documentIssuedAt)}
                />
              </DsField>

              <DsField label="Data de validade" htmlFor="employee-documentExpiresAt" required error={errors.documentExpiresAt}>
                <DsInput
                  id="employee-documentExpiresAt"
                  type="date"
                  value={values.documentExpiresAt}
                  onChange={(event) => update('documentExpiresAt', event.target.value)}
                  invalid={Boolean(errors.documentExpiresAt)}
                />
              </DsField>

              {requiresVisa && (
                <>
                  <DsField label="N.º do visto de trabalho" htmlFor="employee-workVisaNumber" required error={errors.workVisaNumber}>
                    <DsInput
                      id="employee-workVisaNumber"
                      value={values.workVisaNumber}
                      onChange={(event) => update('workVisaNumber', event.target.value)}
                      invalid={Boolean(errors.workVisaNumber)}
                    />
                  </DsField>

                  <DsField label="Validade do visto" htmlFor="employee-workVisaExpiresAt" required error={errors.workVisaExpiresAt}>
                    <DsInput
                      id="employee-workVisaExpiresAt"
                      type="date"
                      value={values.workVisaExpiresAt}
                      onChange={(event) => update('workVisaExpiresAt', event.target.value)}
                      invalid={Boolean(errors.workVisaExpiresAt)}
                    />
                  </DsField>
                </>
              )}
            </div>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Morada</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Província" htmlFor="employee-province" required error={errors.province}>
                <DsSelect
                  id="employee-province"
                  value={values.province}
                  onChange={(event) => update('province', event.target.value)}
                  invalid={Boolean(errors.province)}
                  placeholder="Selecionar província"
                  options={Array.from(new Set([...PROVINCES, values.province].filter(Boolean))).map(
                    (province) => ({ value: province, label: province })
                  )}
                />
              </DsField>

              <DsField label="Município" htmlFor="employee-municipality" required error={errors.municipality}>
                <DsInput
                  id="employee-municipality"
                  value={values.municipality}
                  onChange={(event) => update('municipality', event.target.value)}
                  invalid={Boolean(errors.municipality)}
                  placeholder="Ex.: Luanda"
                />
              </DsField>

              <DsField label="Morada completa" htmlFor="employee-address" required error={errors.address} className="md:col-span-2">
                <DsInput
                  id="employee-address"
                  value={values.address}
                  onChange={(event) => update('address', event.target.value)}
                  invalid={Boolean(errors.address)}
                  placeholder="Rua, número, bairro"
                />
              </DsField>
            </div>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Habilitações literárias</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Nível académico" htmlFor="employee-educationLevel" required error={errors.educationLevel}>
                <DsSelect
                  id="employee-educationLevel"
                  value={values.educationLevel}
                  onChange={(event) => update('educationLevel', event.target.value as FormValues['educationLevel'])}
                  invalid={Boolean(errors.educationLevel)}
                  placeholder="Selecionar nível"
                  options={EDUCATION_LEVELS.map((level) => ({ value: level, label: level }))}
                />
              </DsField>

              <DsField label="Curso / área" htmlFor="employee-educationCourse" optional>
                <DsInput
                  id="employee-educationCourse"
                  value={values.educationCourse}
                  onChange={(event) => update('educationCourse', event.target.value)}
                  placeholder="Ex.: Engenharia Informática"
                />
              </DsField>

              <DsField label="Instituição" htmlFor="employee-educationInstitution" optional>
                <DsInput
                  id="employee-educationInstitution"
                  value={values.educationInstitution}
                  onChange={(event) => update('educationInstitution', event.target.value)}
                  placeholder="Ex.: Universidade Agostinho Neto"
                />
              </DsField>

              <DsField label="Ano de conclusão" htmlFor="employee-educationCompletionYear" optional>
                <DsInput
                  id="employee-educationCompletionYear"
                  inputMode="numeric"
                  value={values.educationCompletionYear}
                  onChange={(event) => update('educationCompletionYear', event.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Ex.: 2015"
                />
              </DsField>
            </div>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Informação profissional</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Departamento" htmlFor="employee-department" required error={errors.department} hint="Equipa a que o colaborador pertence.">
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

              <DsField label="Cargo" htmlFor="employee-role" required error={errors.role} hint="Função exercida atualmente.">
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

              <DsField label="Profissão" htmlFor="employee-profession" required error={errors.profession} hint="Profissão declarada para o mapa RENT.">
                <DsInput
                  id="employee-profession"
                  value={values.profession}
                  onChange={(event) => update('profession', event.target.value)}
                  invalid={Boolean(errors.profession)}
                  placeholder="Ex.: Engenheiro de Software"
                />
              </DsField>

              <DsField label="Categoria profissional" htmlFor="employee-professionalCategory" required error={errors.professionalCategory} hint="Nível de qualificação ou categoria interna.">
                <DsInput
                  id="employee-professionalCategory"
                  value={values.professionalCategory}
                  onChange={(event) => update('professionalCategory', event.target.value)}
                  invalid={Boolean(errors.professionalCategory)}
                  placeholder="Ex.: Técnico Superior"
                />
              </DsField>

              <DsField label="Centro de trabalho" htmlFor="employee-workCenter" required error={errors.workCenter} hint="Estabelecimento ou unidade onde presta serviço.">
                <DsInput
                  id="employee-workCenter"
                  value={values.workCenter}
                  onChange={(event) => update('workCenter', event.target.value)}
                  invalid={Boolean(errors.workCenter)}
                  placeholder="Ex.: Sede - Luanda"
                />
              </DsField>

              <DsField label="Data de admissão" htmlFor="employee-joinDate" required error={errors.joinDate} hint="Início efetivo do contrato.">
                <DsInput
                  id="employee-joinDate"
                  type="date"
                  value={values.joinDate}
                  onChange={(event) => update('joinDate', event.target.value)}
                  invalid={Boolean(errors.joinDate)}
                />
              </DsField>

              <DsField label="Tipo de contrato" hint="Define o regime aplicado na folha.">
                <DsSegmented
                  name="employee-contract"
                  value={values.contract}
                  onChange={(value) => update('contract', value as Employee['contract'])}
                  options={CONTRACT_TYPES.map((contract) => ({ value: contract, label: contract }))}
                  ariaLabel="Tipo de contrato"
                />
              </DsField>

              <DsField label="Fim do contrato" htmlFor="employee-contractEndDate" error={errors.contractEndDate} hint="Obrigatório para contratos e estágios.">
                <DsInput
                  id="employee-contractEndDate"
                  type="date"
                  value={values.contractEndDate}
                  onChange={(event) => update('contractEndDate', event.target.value)}
                  invalid={Boolean(errors.contractEndDate)}
                />
              </DsField>

              <DsField label="Situação profissional" htmlFor="employee-professionalSituation" required error={errors.professionalSituation}>
                <DsSelect
                  id="employee-professionalSituation"
                  value={values.professionalSituation}
                  onChange={(event) => update('professionalSituation', event.target.value as FormValues['professionalSituation'])}
                  invalid={Boolean(errors.professionalSituation)}
                  placeholder="Selecionar situação"
                  options={PROFESSIONAL_SITUATIONS.map((situation) => ({ value: situation, label: situation }))}
                />
              </DsField>

              <DsField label="Horas de trabalho diárias" htmlFor="employee-dailyHours" required error={errors.dailyHours}>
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

              <DsField label="Horas de trabalho semanais" htmlFor="employee-weeklyHours" required error={errors.weeklyHours}>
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
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-1 text-ds-label font-bold text-ds-ink">Remuneração</h2>
            <p className="mb-3 text-ds-xs text-ds-subtle">
              O salário base é usado como referência na folha de pagamento deste colaborador.
            </p>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField
                label="Salário base"
                htmlFor="employee-salary"
                required
                error={errors.salary}
                hint="Valor bruto mensal em kwanzas (AOA)."
              >
                <div className="relative">
                  <DsInput
                    id="employee-salary"
                    type="text"
                    inputMode="numeric"
                    value={values.salary}
                    onChange={(event) => update('salary', formatMoney(parseMoney(event.target.value)))}
                    invalid={Boolean(errors.salary)}
                    placeholder="Ex.: 480.000"
                    className="pr-14"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ds-xs font-bold text-ds-subtle">
                    AOA
                  </span>
                </div>
              </DsField>

              <div className="flex items-end">
                <div className="w-full rounded-ds-sm border border-ds-brand-tint bg-ds-brand-soft px-3.5 py-2.5">
                  <p className="text-ds-micro font-bold uppercase text-ds-brand">Impacto na folha</p>
                  <p className="mt-0.5 text-ds-label font-semibold text-ds-brand-ink tabular-nums">
                    {formatMoney(salary)} AOA <span className="font-normal text-ds-brand">/ mês</span>
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Contacto de emergência</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="Nome" htmlFor="employee-emergencyContactName" optional>
                <DsInput
                  id="employee-emergencyContactName"
                  value={values.emergencyContactName}
                  onChange={(event) => update('emergencyContactName', event.target.value)}
                  placeholder="Ex.: Marta Silva"
                />
              </DsField>

              <DsField label="Parentesco" htmlFor="employee-emergencyContactRelation" optional>
                <DsInput
                  id="employee-emergencyContactRelation"
                  value={values.emergencyContactRelation}
                  onChange={(event) => update('emergencyContactRelation', event.target.value)}
                  placeholder="Ex.: Cônjuge, mãe, irmão"
                />
              </DsField>

              <DsField label="Telefone de emergência" htmlFor="employee-emergencyContactPhone" optional error={errors.emergencyContactPhone}>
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
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Dados bancários e agregado familiar</h2>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 md:grid-cols-2">
              <DsField label="IBAN" htmlFor="employee-iban" optional error={errors.iban} hint="Conta usada para pagamento de salários.">
                <DsInput
                  id="employee-iban"
                  value={values.iban}
                  onChange={(event) => update('iban', event.target.value.toUpperCase())}
                  invalid={Boolean(errors.iban)}
                  placeholder="AO06000600000123456789101"
                />
              </DsField>

              <DsField label="Dependentes" htmlFor="employee-dependents" optional error={errors.dependents} hint="Número de dependentes a cargo.">
                <DsInput
                  id="employee-dependents"
                  type="number"
                  min={0}
                  max={99}
                  value={values.dependents}
                  onChange={(event) => update('dependents', event.target.value)}
                  invalid={Boolean(errors.dependents)}
                />
              </DsField>

              <DsField label="Observações" htmlFor="employee-notes" optional hint="Visível apenas para administradores de RH." className="md:col-span-2">
                <DsTextarea
                  id="employee-notes"
                  value={values.notes}
                  onChange={(event) => update('notes', event.target.value)}
                  rows={3}
                  placeholder="Notas internas sobre o colaborador, competências relevantes, etc."
                />
              </DsField>
            </div>
          </section>

          <section className="mt-6 border-t border-ds-line-soft pt-5">
            <h2 className="mb-3 text-ds-label font-bold text-ds-ink">Estado</h2>
            <DsSwitch
              checked={values.active}
              onChange={(checked) => update('active', checked)}
              label={values.active ? 'Funcionário ativo' : 'Funcionário inativo'}
              ariaLabel="Funcionário ativo"
            />
            <p className="mt-1.5 text-ds-xs text-ds-subtle">
              Colaboradores inativos mantêm o histórico, mas não aparecem nas listas operacionais.
            </p>
          </section>
        </DsCardBody>

        <DsCardFooter className="flex flex-wrap items-center justify-end gap-2.5 bg-ds-surface-muted">
          <span className="mr-auto text-ds-xs text-ds-subtle">
            Os campos com <span className="text-ds-brand">*</span> são obrigatórios.
          </span>
          <DsButton variant="secondary" size="md" type="button" onClick={handleCancel}>
            Cancelar
          </DsButton>
          <DsButton variant="primary" size="md" type="submit">
            <Check className="h-4 w-4" />
            {employee ? 'Guardar alterações' : 'Criar funcionário'}
          </DsButton>
        </DsCardFooter>
      </form>
    </DsCard>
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
              <dt className="text-ds-micro font-bold uppercase text-ds-muted">{item.label}</dt>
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
    {
      icon: MapPin,
      label: 'Localização',
      value: employee.location || <span className="text-ds-subtle">Não indicada</span>,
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
    { icon: Phone, label: 'Contacto de emergência', value: show(employee.emergencyContactName) },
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
    { icon: FileText, label: 'Visto de trabalho', value: show(employee.workVisaNumber) },
    { icon: CalendarDays, label: 'Validade do visto', value: showDate(employee.workVisaExpiresAt) },
  ];

  const addressItems: DetailItem[] = [
    { icon: MapPin, label: 'Província', value: show(employee.province) },
    { icon: MapPin, label: 'Município', value: show(employee.municipality) },
    { icon: MapPin, label: 'Morada', value: show(employee.address) },
    { icon: MapPin, label: 'Localização', value: show(employee.location) },
  ];

  const educationItems: DetailItem[] = [
    { icon: GraduationCap, label: 'Nível académico', value: show(employee.educationLevel) },
    { icon: GraduationCap, label: 'Curso / área', value: show(employee.educationCourse) },
    { icon: GraduationCap, label: 'Instituição', value: show(employee.educationInstitution) },
    { icon: CalendarDays, label: 'Ano de conclusão', value: show(employee.educationCompletionYear) },
  ];

  const professionalCharacterization: DetailItem[] = [
    { icon: Briefcase, label: 'Profissão', value: show(employee.profession) },
    { icon: Briefcase, label: 'Categoria profissional', value: show(employee.professionalCategory) },
    { icon: Building2, label: 'Centro de trabalho', value: show(employee.workCenter) },
    { icon: UserRound, label: 'Situação profissional', value: show(employee.professionalSituation) },
    { icon: Clock, label: 'Horas diárias', value: employee.dailyHours !== undefined ? `${employee.dailyHours}h` : show(undefined) },
    { icon: Clock, label: 'Horas semanais', value: employee.weeklyHours !== undefined ? `${employee.weeklyHours}h` : show(undefined) },
    { icon: CalendarDays, label: 'Fim do contrato', value: showDate(employee.contractEndDate) },
  ];

  const bankItems: DetailItem[] = [
    { icon: Wallet, label: 'IBAN', value: show(employee.iban) },
    { icon: Users, label: 'Dependentes', value: show(employee.dependents) },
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
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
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
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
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

interface EmployeesProps {
  initialView?: 'list' | 'form';
}

export default function Employees({ initialView = 'list' }: EmployeesProps) {
  const { employees, payroll, departments, addEmployee, updateEmployee, deleteEmployee } = useHr();
  const [view, setView] = useState<'list' | 'form' | 'profile'>(initialView);
  const [origin, setOrigin] = useState<'list' | 'profile'>('list');
  const [editing, setEditing] = useState<Employee | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [inviteTarget, setInviteTarget] = useState<Employee | null>(null);
  const [importOpen, setImportOpen] = useState(false);


  const selected = employees.find((employee) => employee.id === selectedId) ?? null;
  const selectedPayroll = selected
    ? payroll.find((entry) => entry.employeeId === selected.id && entry.period === CURRENT_PERIOD) ??
      payroll.find((entry) => entry.employeeId === selected.id) ??
      null
    : null;

  const visibleEmployees = useMemo(() => {
    const query = search.trim().toLowerCase();

    return employees.filter((employee) => {
      const matchesQuery =
        !query ||
        employee.name.toLowerCase().includes(query) ||
        employee.email.toLowerCase().includes(query) ||
        employee.role.toLowerCase().includes(query);
      const matchesDepartment = !departmentFilter || employee.department === departmentFilter;
      const matchesStatus = !statusFilter || employee.status === statusFilter;

      return matchesQuery && matchesDepartment && matchesStatus;
    });
  }, [employees, search, departmentFilter, statusFilter]);

  const openCreate = () => {
    setOrigin('list');
    setEditing(null);
    setView('form');
    window.scrollTo({ top: 0 });
  };

  const openEdit = (employee: Employee) => {
    setOrigin(view === 'profile' ? 'profile' : 'list');
    setEditing(employee);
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
      location: values.location.trim(),
      birthDate: values.birthDate,
      gender: values.gender || undefined,
      maritalStatus: values.maritalStatus || undefined,
      nationality: values.nationality.trim() || undefined,
      birthPlace: values.birthPlace.trim() || undefined,
      documentType: values.documentType || undefined,
      documentNumber: values.documentNumber.trim() || undefined,
      documentIssuedAt: values.documentIssuedAt || undefined,
      documentExpiresAt: values.documentExpiresAt || undefined,
      workVisaNumber: values.workVisaNumber.trim() || undefined,
      workVisaExpiresAt: values.workVisaExpiresAt || undefined,
      province: values.province || undefined,
      municipality: values.municipality.trim() || undefined,
      address: values.address.trim() || undefined,
      educationLevel: values.educationLevel || undefined,
      educationCourse: values.educationCourse.trim() || undefined,
      educationInstitution: values.educationInstitution.trim() || undefined,
      educationCompletionYear: values.educationCompletionYear.trim() || undefined,
      department: values.department,
      role: values.role.trim(),
      profession: values.profession.trim() || undefined,
      professionalCategory: values.professionalCategory.trim() || undefined,
      workCenter: values.workCenter.trim() || undefined,
      professionalSituation: values.professionalSituation || undefined,
      contractEndDate:
        values.contract === 'Efetivo' ? undefined : values.contractEndDate || undefined,
      dailyHours: Number(values.dailyHours) || undefined,
      weeklyHours: Number(values.weeklyHours) || undefined,
      salary: parseMoney(values.salary),
      emergencyContactName: values.emergencyContactName.trim() || undefined,
      emergencyContactRelation: values.emergencyContactRelation.trim() || undefined,
      emergencyContactPhone: values.emergencyContactPhone.trim() || undefined,
      iban: values.iban.trim() || undefined,
      dependents: Number(values.dependents) || 0,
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
          { header: 'Visto de trabalho', width: 16, value: (employee) => employee.workVisaNumber },
          { header: 'Validade do visto', width: 12, value: (employee) => employee.workVisaExpiresAt },
          { header: 'Província', width: 14, value: (employee) => employee.province },
          { header: 'Município', width: 14, value: (employee) => employee.municipality },
          { header: 'Morada', width: 30, value: (employee) => employee.address },
          { header: 'E-mail', width: 26, value: (employee) => employee.email },
          { header: 'Telefone', width: 16, value: (employee) => employee.phone },
          { header: 'Departamento', width: 18, value: (employee) => employee.department },
          { header: 'Cargo', width: 22, value: (employee) => employee.role },
          { header: 'Profissão', width: 24, value: (employee) => employee.profession },
          { header: 'Categoria profissional', width: 20, value: (employee) => employee.professionalCategory },
          { header: 'Centro de trabalho', width: 20, value: (employee) => employee.workCenter },
          { header: 'Situação profissional', width: 18, value: (employee) => employee.professionalSituation },
          { header: 'Admissão', width: 12, value: (employee) => employee.joinDate },
          { header: 'Contrato', width: 14, value: (employee) => employee.contract },
          { header: 'Fim do contrato', width: 12, value: (employee) => employee.contractEndDate },
          { header: 'Horas diárias', width: 12, value: (employee) => employee.dailyHours },
          { header: 'Horas semanais', width: 12, value: (employee) => employee.weeklyHours },
          { header: 'Habilitações', width: 18, value: (employee) => employee.educationLevel },
          { header: 'Curso / área', width: 22, value: (employee) => employee.educationCourse },
          { header: 'Instituição', width: 24, value: (employee) => employee.educationInstitution },
          { header: 'Ano de conclusão', width: 12, value: (employee) => employee.educationCompletionYear },
          { header: 'Salário base (AOA)', width: 16, value: (employee) => employee.salary },
          { header: 'Estado', width: 12, value: (employee) => employee.status },
          { header: 'Contacto de emergência', width: 22, value: (employee) => employee.emergencyContactName },
          { header: 'Parentesco', width: 14, value: (employee) => employee.emergencyContactRelation },
          { header: 'Tel. emergência', width: 16, value: (employee) => employee.emergencyContactPhone },
          { header: 'IBAN', width: 28, value: (employee) => employee.iban },
          { header: 'Dependentes', width: 12, value: (employee) => employee.dependents },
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


  if (view === 'form') {
    return (
      <div className="space-y-5">
        <DsPageHeader
          title={editing ? 'Editar funcionário' : 'Novo funcionário'}
          description={
            editing
              ? `Atualize os dados de ${editing.name}.`
              : 'Preencha os dados para adicionar um colaborador ao quadro.'
          }
        />
        <EmployeeForm employee={editing} onSubmit={saveEmployee} onCancel={closeForm} />
      </div>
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
    <div className="space-y-5">
      <DsPageHeader
        title="Funcionários"
        description="Consulte, edite e gerencie o quadro de colaboradores da empresa."
        actions={
          <>
            <DsButton variant="secondary" size="md" onClick={() => setImportOpen(true)}>
              <FileUp className="h-4 w-4" />
              Importar
            </DsButton>
            <DsButton variant="secondary" size="md" onClick={exportVisible}>
              <Download className="h-4 w-4" />
              Mapa de caracterização
            </DsButton>
            <DsButton variant="primary" size="md" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Novo funcionário
            </DsButton>
          </>
        }
      />

      <DsCard>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-ds-line-soft px-5 py-3.5">
          <div className="relative min-w-[220px] max-w-[340px] flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ds-subtle" />
            <DsInput
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nome, e-mail ou cargo…"
              aria-label="Buscar funcionários"
              className="h-[34px] pl-9 text-ds-sm"
            />
          </div>

          <DsSelect
            value={departmentFilter}
            onChange={(event) => setDepartmentFilter(event.target.value)}
            aria-label="Filtrar por departamento"
            placeholder="Todos os departamentos"
            options={departments.map((department) => ({ value: department.name, label: department.name }))}
            className="h-[34px] w-auto min-w-[190px] text-ds-sm"
          />

          <DsSelect
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filtrar por estado"
            placeholder="Todos os estados"
            options={[
              { value: 'Ativo', label: 'Ativo' },
              { value: 'Inativo', label: 'Inativo' },
            ]}
            className="h-[34px] w-auto min-w-[160px] text-ds-sm"
          />

          <span className="ml-auto whitespace-nowrap text-ds-sm text-ds-muted">
            {employees.length} {employees.length === 1 ? 'funcionário' : 'funcionários'}
          </span>
        </div>

        {visibleEmployees.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left" aria-label="Lista de funcionários">
                <thead className="border-b border-ds-line-soft bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                  <tr>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Nome</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Departamento</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Cargo</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Salário base</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Estado</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 font-bold">Admissão</th>
                    <th scope="col" className="whitespace-nowrap px-5 py-2.5 text-right font-bold">Ações</th>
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
                      className="cursor-pointer border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-brand-soft focus-visible:bg-ds-brand-soft focus-visible:outline-none"
                    >
                      <td className="px-5 py-2.5">
                        <div className="flex min-w-[200px] items-center gap-2.5">
                          <DsAvatar name={employee.name} src={mediaSrc(employee.photoUrl)} size="md" />
                          <div className="min-w-0">
                            <p className="truncate text-ds-label font-semibold text-ds-ink">{employee.name}</p>
                            <p className="truncate text-ds-xs text-ds-muted">{employee.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-2.5 text-ds-label">{employee.department}</td>
                      <td className="px-5 py-2.5 text-ds-label">{employee.role}</td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-right text-ds-label text-ds-body tabular-nums">
                        {formatMoney(employee.salary)}
                      </td>
                      <td className="px-5 py-2.5">
                        <DsBadge tone={employee.status === 'Ativo' ? 'success' : 'warning'} dot>
                          {employee.status}
                        </DsBadge>
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ds-sm text-ds-muted tabular-nums">
                        {formatDateShort(employee.joinDate)}
                      </td>
                      <td className="px-5 py-2.5">
                        <div
                          className="flex items-center justify-end gap-1"
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => event.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setInviteTarget(employee)}
                            aria-label={`Convidar ${employee.name} para o portal`}
                            title="Portal do colaborador"
                            className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(employee)}
                            aria-label={`Editar ${employee.name}`}
                            title="Editar"
                            className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(employee)}
                            aria-label={`Eliminar ${employee.name}`}
                            title="Eliminar"
                            className="grid h-[30px] w-[30px] place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-danger-soft hover:text-ds-danger-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-ds-line-soft px-5 py-3 text-ds-sm text-ds-muted">
              <span>
                Mostrando 1–{visibleEmployees.length} de {visibleEmployees.length}
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled
                  aria-label="Página anterior"
                  className="h-[30px] min-w-[30px] rounded-ds-sm border border-ds-line bg-ds-surface px-2 text-ds-sm font-semibold text-ds-body disabled:opacity-45"
                >
                  ‹
                </button>
                <button
                  type="button"
                  aria-current="page"
                  className="h-[30px] min-w-[30px] rounded-ds-sm border border-ds-brand-tint bg-ds-brand-soft px-2 text-ds-sm font-semibold text-ds-brand-ink"
                >
                  1
                </button>
                <button
                  type="button"
                  disabled
                  aria-label="Página seguinte"
                  className="h-[30px] min-w-[30px] rounded-ds-sm border border-ds-line bg-ds-surface px-2 text-ds-sm font-semibold text-ds-body disabled:opacity-45"
                >
                  ›
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2 px-5 py-14 text-center">
            <div className="grid h-11 w-11 place-items-center rounded-ds bg-ds-brand-soft text-ds-brand">
              <Users className="h-5 w-5" />
            </div>
            <h3 className="mt-1 text-ds-heading text-ds-ink">Nenhum funcionário encontrado</h3>
            <p className="text-ds-label text-ds-muted">Ajuste os filtros ou crie um novo funcionário.</p>
            <DsButton variant="secondary" className="mt-2" onClick={clearFilters}>
              Limpar filtros
            </DsButton>
          </div>
        )}
      </DsCard>

      {deleteDialog}

      <EmployeeInviteDialog
        open={inviteTarget !== null}
        employee={inviteTarget}
        onClose={() => setInviteTarget(null)}
      />

      <EmployeeImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
