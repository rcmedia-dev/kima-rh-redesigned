# Kima RH — Auditoria funcional, UX do gestor de RH e plano de evolução

**Data:** 27/11/2026  
**Âmbito:** aplicação web + desktop (Tauri), código em `src/`, camada de dados em `src/lib/db` e `src/lib/appwrite`, documentação em `bd_implementation.md`.  
**Método:** revisão de código, build de produção, simulação dos fluxos de utilizador e inspeção da persistência.  
**Limitação:** não existe suite de testes automatizados no projeto. Os resultados são uma auditoria funcional baseada na implementação; o build de produção (`npm run build`) passa.

---

## 0. Veredicto em uma frase

O Kima RH tem uma **base visual e de componentes muito boa** e um desenho de dados offline-first promissor, mas neste momento é um **protótipo de demonstração**: os módulos não partilham dados, a maioria das telas perde o que foi editado ao navegar, o dashboard mostra números fictícios e o gestor de RH não tem um fluxo de decisão fiável.

---

## 1. Sumário executivo

### 1.1 Maturidade por dimensão

| Dimensão | Nota | Leitura |
|---|---:|---|
| UI / Design System | 7/10 | Consistente, moderna, com bons estados vazios e formulários. |
| CRUD por módulo | 5/10 | Existe em todas as telas, mas metade vive só em memória. |
| Integridade de dados | 2/10 | Duplicados, contadores estáticos, relações por nome, sem período. |
| Persistência | 3/10 | Desktop: só funcionários e folha. Web: nada persiste. |
| Segurança e autorização | 2/10 | Login simulado, admin hardcoded, sem RBAC efectivo. |
| Fluxo operacional de RH | 2/10 | Falta aprovação, saldo de férias, fecho de folha, atribuição de escalas. |
| Relatórios e operação | 1/10 | Exportações são stubs; métricas não são derivadas. |
| Qualidade / testes | 3/10 | Build e TypeScript passam; lint sem configuração; zero testes. |

### 1.2 Os três problemas estruturais

1. **Fonte de verdade fragmentada.** Só `employees` e `payroll` estão no `HrProvider`. Frequência, licenças, escalas, eventos, cargos e departamentos usam `MOCK_*` e `useState` local. Como cada ecrã é remontado com `key={activeTab}` (`App.tsx:104-121`), tudo o que é criado ou editado nessas telas desaparece ao mudar de menu.
2. **Os módulos não se falam.** Um funcionário novo não aparece em Frequência, Licenças ou Eventos; um departamento criado não aparece no formulário de funcionário; aprovar uma licença não altera a frequência nem o dashboard; uma escala não atribui pessoas.
3. **O gestor de RH não tem um fluxo de trabalho.** O dashboard responde a “como está a empresa?” com números inventados, mas não responde à pergunta que importa: **“o que tenho de fazer hoje?”**.

### 1.3 O que isso significa para o negócio

- Risco de **perda de trabalho** e de decisões tomadas sobre dados errados.
- Risco de **folha duplicada ou alterada retroactivamente** (mudar o salário reescreve lançamentos já pagos).
- Risco de **acesso indevido**: o perfil “employee” esconde o menu, mas não protege os dados nem as acções.
- Impossibilidade de demonstrar o produto a um cliente real sem explicar “isto é só demonstração”.

---

## 2. O que está bom (e deve ser preservado)

1. **Design system coerente e com identidade.** Tokens em `src/index.css` e `tailwind.config.js`, componentes `Ds*` reutilizáveis (Card, Button, Badge, Dialog, Form, PageHeader, StatCard). O produto não parece um template genérico.
2. **Padrões de ecrã completos.** Todas as listas têm pesquisa, filtros, tabela, estados vazios, confirmação de eliminação e toast. Isso é mais do que muitos MVPs têm.
3. **Formulários bem cuidados.** Validação inline, hints, `aria-invalid`, foco no primeiro erro, formatação de AOA, totais calculados em tempo real, `DsSegmented`/`DsSwitch` acessíveis.
4. **A semente da arquitectura certa em Funcionários/Folha.** `HrProvider` + `hrRepository` + `employeeId` + soft delete + `version` + `outbox` é a direcção correcta. O erro é não a ter estendido aos restantes módulos.
5. **Documentação de arquitectura sólida.** `bd_implementation.md` identifica correctamente UUIDs, soft delete, contadores derivados, multi-tenant e sync por cursor.
6. **Desktop offline-first já funcional para o núcleo.** SQLite com migrações, seed e persistência entre arranques (documentado como verificado).
7. **Acessibilidade acima da média.** Labels, `aria-current`, `role="status"`, foco visível, navegação por teclado nas linhas.
8. **Localização correcta para Angola.** AOA, “Guardar”, “Eliminar”, “Frequência”, datas em português.

---

## 3. O que está funcional vs. quebrado

### 3.1 Funcional

| Área | Estado real |
|---|---|
| Login (demo) | Entra com qualquer e-mail/palavra-passe; sessão em `localStorage`. |
| Funcionários | CRUD completo em memória; no desktop persiste em SQLite; eliminação com confirmação; pesquisa/filtros. |
| Ficha do funcionário | Leitura, edição, eliminação, dados de folha associados. |
| Folha de pagamento | CRUD, cálculo do líquido, marcação como pago; no desktop persiste. |
| Cargos / Departamentos | CRUD em memória, com validação e estados vazios. |
| Frequência | CRUD em memória, cálculo de horas, estatísticas simples. |
| Escalas | CRUD em memória. |
| Licenças | CRUD + aprovar/rejeitar em memória. |
| Eventos | CRUD em memória, ordenação por data. |
| Configurações | UI de empresa e palavra-passe, sem persistência nem efeito real. |
| Build | Passa (`tsc && vite build`). |

### 3.2 Quebrado ou enganador (P0)

| # | Problema | Evidência | Impacto |
|---|---|---|---|
| P0-01 | Dados de módulos não persistem ao navegar | `key={activeTab}` em `App.tsx:104-121`; estados locais em `Attendance.tsx:231`, `Leave.tsx:197`, `Shifts.tsx:207`, `Events.tsx:280`, `Roles.tsx:197`, `Departments.tsx:179` | Perda de trabalho; sensação de produto avariado. |
| P0-02 | Na web, tudo volta aos mocks ao recarregar | `hr.tsx:56` só carrega se `isDesktop()`; adaptador Appwrite existe mas não é usado | Nenhuma persistência real na versão web. |
| P0-03 | Dashboard com métricas fictícias | `Dashboard.tsx:88-123` (248 funcionários, 234 presentes, 14 pendentes), gráficos `40-55`, actividade `232-250`, licenças `263` | Decisões sobre dados falsos; quebra de confiança. |
| P0-04 | Funcionários novos não aparecem nos outros módulos | `Attendance.tsx:141`, `Leave.tsx:117`, `Events.tsx:223`, `Departments.tsx:49` usam `MOCK_EMPLOYEES` | Impossível registar ponto/férias/evento para quem foi contratado. |
| P0-05 | Departamentos e cargos criados não aparecem no formulário de funcionário | `Employees.tsx:202/216` usam `MOCK_DEPARTMENTS`/`MOCK_ROLES` | Cadastro obriga a usar dados antigos. |
| P0-06 | Folha sem período e com duplicados | `PayrollEntry` não tem `period` (`mockData.ts:445-457`); `addPayrollEntry` não verifica duplicado (`hr.tsx:131-135`) | Vários lançamentos para a mesma pessoa/mês; totais errados. |
| P0-07 | Alterar salário reescreve lançamentos já pagos | `hr.tsx:100-108` actualiza todos os lançamentos do funcionário | Histórico financeiro corrompido; risco de auditoria. |
| P0-08 | Login simulado e admin hardcoded | `App.tsx:48/65`; `Login.tsx:78-82` | Qualquer pessoa entra; credenciais no bundle. |
| P0-09 | Sem autorização real | `renderContent` não valida role (`App.tsx:99-135`); `HrProvider` carrega folha para todos | “employee” acede a dados e acções de RH. |
| P0-10 | Aprovar licença não produz efeitos | `Leave.tsx:277-285` só altera estado local | Frequência, dashboard e folha ficam dessincronizados. |
| P0-11 | Novas escalas não atribuem colaboradores | `Shifts.tsx:278` cria com `employees: 0`; não há ecrã de atribuição | Escalas são decorativas. |
| P0-12 | Exportações são placeholders | “Exportação preparada (demonstração)” em 7 ecrãs | Nenhum entregável para o negócio. |

### 3.3 Parcial / frágil

- Registo de ponto exige hora de entrada mesmo para “Ausente”/“Férias” (`Attendance.tsx:98-108`).
- Estado “Atraso” não é calculado a partir da hora; é escolhido manualmente.
- Sem detecção de duplicados (mesmo funcionário/dia) ou sobreposição de férias.
- Saldo de férias, dias úteis, feriados e meios-dias não existem.
- Contadores `department.employees` e `role.employees` são estáticos; nunca derivam dos funcionários.
- Relações por **nome** em Frequência/Licenças/Eventos, em vez de `employeeId`.
- Ficha mostra `#${String(employee.id).padStart(4,'0')}` → `#emp-1`/UUID, não um número legível (`Employees.tsx:422`).
- Tabelas dizem “Mostrando 1–N de N” com paginação desactivada em 8 ecrãs.
- Notificações do header são estáticas e não navegam para o item (`Header.tsx:31-64`).
- Configurações usam dados de Portugal (Lisboa, +351, NIF) num produto angolano (`Settings.tsx:68-76`) e não persistem.
- Sidebar fixa de 256 px, sem menu móvel; em ecrãs pequenos o conteúdo esmaga.
- `npm run lint` falha por ausência de configuração do ESLint.
- Bundle único de ~889 kB (recharts + framer-motion) sem code splitting.
- Sem error boundary, sem estado de erro/loading da base de dados, sem indicador de sincronização.

---

## 4. Testes de fluxo — resultados

> Legenda: **Passa** = comportamento correcto; **Parcial** = funciona só no cenário feliz ou só em memória; **Falha** = não cumpre o esperado.

| ID | Cenário | Esperado | Observado | Estado |
|---|---|---|---|---|
| FT-01 | Login com credenciais válidas | Entrar | Entra | Passa (demo) |
| FT-02 | Login com palavra-passe errada | Recusar | Entra na mesma | **Falha** |
| FT-03 | Sessão sobrevive ao refresh | Manter sessão | Mantém via localStorage | Passa |
| FT-04 | Perfil “employee” não acede à folha | Bloquear rota e dados | Menu esconde, dados carregam; quick action “Adicionar funcionário” continua visível | **Falha** |
| FT-05 | Criar funcionário | Aparece na lista e na folha | Sim, com lançamento automático | Passa |
| FT-06 | Recarregar a web após criar funcionário | Manter dados | Volta aos 6 mocks | **Falha** |
| FT-07 | Reabrir o desktop | Manter dados | Persiste (SQLite) | Passa |
| FT-08 | Usar funcionário novo na Frequência | Aparecer no select | Não aparece | **Falha** |
| FT-09 | Usar funcionário novo nas Licenças/Eventos | Aparecer no select | Não aparece | **Falha** |
| FT-10 | Editar nome do funcionário | Reflectir na folha e restantes módulos | Folha sim; restantes não | **Parcial** |
| FT-11 | Eliminar funcionário | Remover de todos os módulos | Remove da lista e folha; frequência/licenças/eventos mantêm o nome | **Falha** |
| FT-12 | Criar dois funcionários com o mesmo e-mail | Bloquear duplicado | Permite | **Falha** |
| FT-13 | Total de funcionários no dashboard | Igual à lista | 248 vs 6 | **Falha** |
| FT-14 | Presentes hoje no dashboard | Derivado da frequência de hoje | Fixo em 234 | **Falha** |
| FT-15 | Licenças pendentes no dashboard | Derivado dos pedidos reais | Fixo em 14 e lista mock | **Falha** |
| FT-16 | Actividade recente | Derivada de auditoria | Nomes fictícios | **Falha** |
| FT-17 | Criar departamento e usá-lo num funcionário | Aparecer no select | Não aparece | **Falha** |
| FT-18 | Criar cargo e usá-lo num funcionário | Aparecer no select | Não aparece | **Falha** |
| FT-19 | Transferir funcionário de departamento | Contador do departamento actualizar | Fica estático | **Falha** |
| FT-20 | Registar presença | Guardar e reflectir no dashboard | Guarda em memória; dashboard ignora | **Parcial** |
| FT-21 | Registar ausência/férias sem hora | Permitir | Exige hora de entrada | **Falha** |
| FT-22 | Entrada às 08:30 | Marcar atraso automaticamente | Exige escolha manual | **Falha** |
| FT-23 | Dois registos do mesmo funcionário no mesmo dia | Bloquear ou consolidar | Permite duplicar | **Falha** |
| FT-24 | Aprovar licença | Actualizar dashboard, frequência e calendário | Só muda a linha | **Falha** |
| FT-25 | Pedidos de férias sobrepostos | Detectar conflito | Permite | **Falha** |
| FT-26 | Saldo de férias do funcionário | Mostrar e actualizar | Não existe | **Falha** |
| FT-27 | Criar lançamento para quem já tem um | Bloquear duplicado do período | Permite | **Falha** |
| FT-28 | Filtrar folha por mês | Existir selector de período | Não existe | **Falha** |
| FT-29 | Alterar salário após pagamento | Manter histórico | Reescreve o lançamento pago | **Falha** |
| FT-30 | Marcar folha como paga | Bloquear edição/eliminação | Continua editável e eliminável | **Falha** |
| FT-31 | Exportar qualquer listagem | Gerar ficheiro | Toast “demonstração” | **Falha** |
| FT-32 | Paginar uma lista | Página 2 funcional | Botões desactivados | **Falha** |
| FT-33 | Atribuir colaborador a escala | Fluxo de atribuição | Não existe | **Falha** |
| FT-34 | Convidar participantes para evento | Seleccionar funcionários reais | Só um número inteiro | **Falha** |
| FT-35 | Guardar dados da empresa | Persistir após refresh | Não persiste | **Falha** |
| FT-36 | Alterar palavra-passe | Passar a exigir a nova | Não tem efeito | **Falha** |
| FT-37 | Notificação “novo pedido” | Abrir o pedido | Notificação estática, sem link | **Falha** |
| FT-38 | Navegar com o botão “voltar” do browser | Voltar ao ecrã anterior | Não existe routing/URL | **Falha** |
| FT-39 | Abrir “Adicionar funcionário” e gravar | Título e menu coerentes | Grava, mas o header continua “Adicionar Funcionário” e o menu não destaca nada | **Falha** |
| FT-40 | Build de produção | Sem erros | Passa | Passa |
| FT-41 | Lint | Sem erros | Falha: sem ficheiro de configuração | **Falha** |
| FT-42 | Testes automatizados | Existirem | Não existem | **Falha** |

### 4.1 Roteiro de reprodução rápida (10 minutos)

1. Entrar com `a@b.com` / `123` → observar que entra sem conta real.
2. Em Funcionários, criar “Teste RH” → ir a Frequência → o select não contém “Teste RH”.
3. Registar um ponto para “Teste RH” (impossível) → voltar atrás e tentar “Ausente” sem hora → formulário bloqueia.
4. Em Licenças, aprovar o pedido do João Silva → voltar ao dashboard → “Solicitações Pendentes” continua 14.
5. Em Folha, criar segundo lançamento para o João Silva → ver dois lançamentos.
6. Editar o salário do João para 999.999 → ver o lançamento pago alterado.
7. Em Configurações, guardar; recarregar → valores originais.
8. Criar um departamento “Operações” → abrir novo funcionário → o select não tem “Operações”.
9. Recarregar a página web → todas as criações desaparecem.

---

## 5. Diagnóstico por ecrã

| Ecrã | O que reflecte hoje | O que devia reflectir |
|---|---|---|
| **Login** | Demonstração; qualquer credencial; admin por e-mail fixo. | Autenticação real, mensagens de erro, recuperação de acesso, selecção de tenant/empresa. |
| **Dashboard** | KPIs/charts/actividade/licenças fictícios; só a tabela de funcionários é real. | “Hoje”: fila de acções, excepções, pessoas fora, folha do mês, contratações, alertas. |
| **Funcionários** | Lista real (store); CRUD; filtros; paginação falsa. | Fonte única de pessoas, com vistas guardadas, acções em massa, exportação e alertas. |
| **Ficha** | Dados pessoais/profissionais, remuneração, folha; sem histórico. | Perfil 360°: jornada, férias, documentos, formação, avaliações, auditoria. |
| **Cargos** | CRUD em memória; contagem estática. | Catálogo de funções ligado a departamentos e faixas salariais; headcount derivado. |
| **Departamentos** | CRUD em memória; gestor escolhido de mocks; contagens estáticas. | Estrutura organizacional real, manager por ID, custo/headcount derivados, orçamento vs. real. |
| **Frequência** | CRUD em memória sobre mocks; sem relação com escalas/férias. | Registo do dia por equipa, excepções, correcções, overtime, fecho mensal. |
| **Escalas** | CRUD em memória; “colaboradores” é um número. | Templates de turno + roster (pessoa/dia), cobertura vs. necessário, trocas. |
| **Licenças** | CRUD em memória; aprovação local. | Inbox com SLA, saldo, conflitos, anexos, calendário de equipa e impacto na folha. |
| **Eventos** | CRUD em memória; participantes é um número. | Agenda com convites, RSVP, formação/certificações e ligação a pessoas. |
| **Folha** | CRUD real; sem período; duplicados; histórico mutável. | Fecho mensal por período, geração, revisão, aprovação, pagamento, lock e exportação. |
| **Configurações** | Formulário de empresa (dados de Portugal) e password sem efeito. | Empresa (AOA, Angola), utilizadores/permissões, políticas, regras de folha, backup/sync. |
| **Header** | Notificações estáticas; perfil com role em inglês. | Notificações geradas por eventos, com deep link, estado lido persistido. |
| **Sidebar** | Navegação por estado; sem URL; sem mobile. | Navegação por rotas, item activo correcto, drawer móvel, pesquisa global. |

---

## 6. Como as telas se ligam hoje (AS-IS)

```
Login (mock)
  └─ App shell (activeTab em memória, sem URL)
       ├─ Dashboard ─────── lê employees do store
       │                    KPIs, gráficos, actividade e licenças = mocks
       ├─ Funcionários ─┐
       │                ├─ HrProvider (employees + payroll)
       ├─ Folha ───────┘     ├─ desktop: SQLite
       │                     └─ web: memória (perde no refresh)
       ├─ Frequência ───── estado local + MOCK_ATTENDANCE + MOCK_EMPLOYEES
       ├─ Licenças ─────── estado local + MOCK_LEAVE_REQUESTS + MOCK_EMPLOYEES
       ├─ Escalas ──────── estado local + MOCK_SHIFTS
       ├─ Eventos ──────── estado local + MOCK_EVENTS + MOCK_EMPLOYEES
       ├─ Cargos ───────── estado local + MOCK_ROLES + MOCK_DEPARTMENTS
       ├─ Departamentos ── estado local + MOCK_DEPARTMENTS + MOCK_EMPLOYEES
       ├─ Configurações ── estado local, sem persistência
       └─ Header ───────── notificações estáticas
```

**Conclusão:** existem duas ilhas reais (Funcionários ↔ Folha) e sete ilhas de demonstração. O dashboard é uma oitava ilha, porque lê apenas uma parte da primeira.

---

## 7. Como as telas devem ligar-se (TO-BE)

### 7.1 Princípio

> **Uma pessoa, um registo. Um período, um fecho. Uma acção, um rasto.**

Tudo o que é “pessoa” referencia `employeeId`. Tudo o que é “tempo” referencia uma data/período. Tudo o que é “dinheiro” referencia um período de folha. O dashboard não tem dados próprios: **deriva** de todos os módulos.

### 7.2 Arquitectura de informação alvo

```
┌──────────────────────────────────────────────────────────────┐
│                     Núcleo de domínio                        │
│  Pessoas • Organização • Tempo • Ausências • Folha • Eventos │
│  Auditoria • Políticas • Sincronização                       │
└───────────────────────────┬──────────────────────────────────┘
        ┌───────────┬───────┼────────┬────────────┬───────────┐
        ▼           ▼       ▼        ▼            ▼           ▼
    Dashboard    Pessoas   Tempo   Ausências    Dinheiro    Sistema
    (Hoje)       (fonte)   (fluxo) (inbox)      (fecho)     (regras)
        ▲           ▲       ▲        ▲            ▲           ▲
        └───────────┴───────┴────────┴────────────┴───────────┘
              eventos de domínio → notificações → auditoria
```

### 7.3 Fluxos que têm de existir

| Fluxo | Cadeia |
|---|---|
| **Contratar** | Funcionários → criar ficha → checklist de onboarding → lançamento de folha em rascunho → dashboard “novas admissões”. |
| **Registar ponto** | Frequência → pessoa + dia → escala esperada + licença aprovada → estado automático → correcção/justificação → fecho mensal → folha. |
| **Pedir/aprovar férias** | Pedido → inbox do gestor → validação de saldo/conflito → aprovação → frequência/calendário/dashboard → impacto na folha (se sem vencimento). |
| **Planear escala** | Escalas → template → roster (pessoa/dia) → cobertura vs. necessário → frequência esperada. |
| **Fechar folha** | Período → gerar a partir de activos → importar variáveis (overtime, faltas, subsídios) → revisão → aprovação → pagamento → lock → exportação. |
| **Agendar evento** | Eventos → participantes (pessoas) → convites/RSVP → formação/certificado → histórico da pessoa. |
| **Alertar** | Qualquer evento de domínio gera notificação com link para o item e estado lido. |

### 7.4 Navegação recomendada

- **Hoje** (dashboard accionável)
- **Pessoas** → Funcionários, Organização (Departamentos, Cargos)
- **Tempo** → Frequência, Escalas, Ausências
- **Dinheiro** → Folha, Relatórios
- **Cultura** → Eventos, Formação
- **Sistema** → Configurações, Auditoria, Sincronização

Complementos transversais: pesquisa global (`Ctrl/Cmd+K`), inbox de aprovações, notificações e selector de período.

---

## 8. O que cada tela deve reflectir

### 8.1 Dashboard “Hoje”

Deve responder, por esta ordem:

1. **O que exige decisão minha?** Fila de acções: férias pendentes, pontos por validar, contratos a expirar, documentos em falta, escalas descobertas, folha por fechar.
2. **Quem não está hoje?** Férias, baixas, atrasos, ausências por justificar.
3. **Como está a equipa?** Activos, admissões/saídas do mês, custo da folha do mês, rotatividade 12 meses.
4. **O que vem aí?** Entrevistas, formações, avaliações, aniversários, eventos.
5. **O que mudou?** Actividade recente vinda da auditoria.

Regras: **cada número é clicável** e abre a lista filtrada correspondente; **nenhum número é hardcoded**; o período (“Hoje”, “Este mês”) é explícito.

### 8.2 Funcionários e ficha

- **Lista:** pessoas reais, filtros combináveis, vistas guardadas, selecção múltipla, exportação, colunas configuráveis.
- **Ficha 360°:** identidade, contrato, gestor, departamento/cargo, remuneração, custo, documentos, formação, equipamentos.
- **Tabs:** Resumo · Jornada · Ausências · Remuneração · Documentos · Histórico.
- **Alertas:** fim de contrato, fim de período experimental, documentos em falta, saldo de férias.
- **Acções:** editar, transferir, promover, suspender, iniciar offboarding, repor acesso.
- **Nunca** mostrar UUID como identificador humano.

### 8.3 Frequência

- Vista por omissão **Hoje**, com o roster esperado (escalas + férias aprovadas).
- Colunas: esperado, entrada, saída, horas, estado, justificação, origem.
- Estados automáticos; “Atraso” calculado pela tolerância da escala.
- Correcções com motivo e aprovação; anexos para justificações.
- Fecho mensal bloqueia o período e produz o resumo para a folha.
- Sem duplicados por pessoa/dia; suporte a turnos nocturnos.

### 8.4 Licenças e ausências

- Inbox com idade do pedido, tipo, saldo, conflitos e equipa afectada.
- Detalhe com calendário da equipa, anexos, histórico de aprovação e comentários.
- Aprovar/rejeitar com motivo obrigatório; auditoria de quem decidiu e quando.
- Saldos anuais por tipo, regras de acumulação, feriados, meios-dias.
- Efeitos automáticos: frequência, dashboard, calendário e folha.

### 8.5 Escalas

- Templates com hora de início/fim, pausa, tolerância e prémio nocturno.
- **Roster**: atribuição pessoa ↔ dia, não um número.
- Cobertura necessária vs. alocada, com lacunas visíveis.
- Trocas e ausências reflectidas no roster.

### 8.6 Folha de pagamento

- Selector de **período** (mês/ano), sempre visível.
- Estados: **Rascunho → Em revisão → Aprovado → Pago → Fechado**.
- Geração automática: um lançamento por funcionário activo e por período.
- Variáveis: overtime, faltas, subsídios, descontos, admissões/saídas proporcionais.
- Revisão com totais por departamento e variação face ao mês anterior.
- Aprovação e lock: depois de pago/fechado, não se edita.
- Exportação (CSV/banco) e recibos.
- Acesso restrito por role.

### 8.7 Eventos

- Agenda mês/semana/dia.
- Participantes escolhidos da lista real de funcionários; RSVP.
- Formação ligada a certificados e validade.
- Entrevistas ligadas a recrutamento (fase futura).

### 8.8 Configurações

- **Empresa:** nome, NIF angolano, morada, moeda AOA, fuso `Africa/Luanda`, locale `pt-AO`, logótipo persistido.
- **Utilizadores e permissões:** Admin RH, Gestor, Colaborador; matriz de acesso.
- **Políticas:** jornada, tolerância, tipos de ausência, saldos, feriados.
- **Folha:** regras de INSS/IRT parametrizáveis, rubricas, aprovações.
- **Dados:** backup/exportação/importação, sincronização, auditoria.
- **Segurança:** palavra-passe real, MFA, sessões activas.

---

## 9. UX do gestor de RH

### 9.1 Persona e dia típico

**Aline, 34 anos, gestora de RH numa empresa angolana de 40–80 pessoas.** Abre o sistema às 8h15. Precisa de saber, em menos de um minuto: quem faltou, o que aguarda aprovação, quem entra/sai este mês e se a folha está a tempo. Depois passa o dia a responder a pedidos, corrigir pontos, actualizar dados e preparar o fecho do mês. Trabalha com interrupções e muitas vezes em rede instável.

### 9.2 Dores → melhorias

| Dor | Como se manifesta hoje | Melhoria proposta |
|---|---|---|
| “Não sei por onde começar” | Dashboard com métricas e gráficos, sem acções. | Fila “Precisa da sua atenção”, ordenada por prazo/impacto. |
| “Os números não batem” | 248 funcionários vs. 6 reais. | Uma só fonte; todos os KPIs derivados e clicáveis. |
| “Perco o que fiz” | Estado local e remontagem por tab. | Store persistente + rotas + guardar automático. |
| “Repito os mesmos dados” | Selects de mocks, relações por nome. | Referências por ID e selectores alimentados pelo domínio. |
| “Aprovações espalhadas” | Cada módulo tem a sua lista. | Inbox única de aprovações (férias, pontos, folha). |
| “A folha é uma caixa negra” | Sem período, duplicados, histórico mutável. | Período, geração, revisão, lock e trilha de auditoria. |
| “Não sei o saldo de férias” | Não existe. | Saldo por pessoa/tipo/ano, visível no pedido e na ficha. |
| “Registar uma falta é estranho” | Exige hora de entrada. | Formulário guiado pelo estado; campos condicionais. |
| “As escalas não servem para nada” | Só um contador de pessoas. | Roster real com cobertura e lacunas. |
| “Tenho medo de estragar dados” | Acções destrutivas sem undo; edições retroactivas. | Confirmação, rascunhos, undo, estados bloqueados, auditoria. |
| “Não consigo exportar” | Botões de demonstração. | CSV/PDF reais em todas as listas e na folha. |
| “As notificações são falsas” | Lista estática. | Notificações de eventos reais com deep link. |
| “Trabalho em rede instável” | Sem indicador de sync. | Estado online/offline, pendentes, última sincronização. |
| “Uso o telemóvel” | Sidebar fixa. | Layout responsivo com drawer. |

### 9.3 Princípios de UX para o gestor

1. **Excepções primeiro, totais depois.** O gestor age sobre o que está fora do normal.
2. **Um clique do número para a lista.** Nenhum KPI é um beco sem saída.
3. **Contexto de período sempre visível.** “Hoje”, “Novembro 2026”, “Últimos 12 meses”.
4. **Acções em massa onde há repetição.** Aprovar 10 férias, validar 20 pontos, marcar 30 pagamentos.
5. **Nunca perder trabalho.** Autosave ou confirmação de saída; rascunhos.
6. **Estados explícitos.** Pendente, aprovado, pago, fechado — com regras claras do que se pode editar.
7. **Auditoria visível.** Quem mudou, quando e porquê.
8. **Pesquisa global e atalhos.** `Ctrl/Cmd+K` para pessoas, pedidos, períodos.
9. **Feedback honesto.** Se a gravação falhar, dizer; não mostrar “sucesso” sempre.
10. **Consistência de língua e moeda.** pt-AO e AOA em todo o produto.

### 9.4 Métricas de UX a acompanhar

| Métrica | Alvo inicial |
|---|---|
| Tempo para aprovar uma licença | < 30 s |
| Tempo para registar uma falta justificada | < 45 s |
| Tempo para fechar a folha de 50 pessoas | < 30 min |
| Passos até encontrar um funcionário | ≤ 2 (pesquisa global) |
| Acções com rasto de auditoria | 100% das acções sensíveis |
| Registos perdidos em navegação/refresh | 0 |

---

## 10. Plano de correcção, melhoria e implementação

> Pressuposto: 1 developer sénior full-time + apoio parcial de design/QA. Estimativas em dias úteis.

### Fase 0 — Estabilizar e dizer a verdade (5–7 dias)

Objectivo: nenhum dado enganador, nenhuma perda silenciosa, nenhum acesso indevido.

- [x] **P0-01** Criar um store de domínio único (ou contextos por área) para todas as entidades; remover `MOCK_*` dos componentes.
- [~] **P0-02** Ligar todas as entidades aos repositórios: snapshot persistido em `localStorage` + hidratação/dual-write no SQLite (desktop). Adaptador Appwrite continua por ligar; web ainda não tem backend.
- [x] **P0-03** Remover todos os números, gráficos, actividades e notificações fictícios; derivar do domínio (ou esconder até existir dados).
- [ ] **P0-04** Corrigir o estado de navegação: routing real (`react-router` ou equivalente), item activo, título e back do browser.
- [ ] **P0-05** Autenticação real (Appwrite Auth ou equivalente), sessão segura, logout, recuperação; remover e-mail admin hardcoded.
- [ ] **P0-06** RBAC efectivo na UI e nos dados: `admin`, `rh`, `gestor`, `colaborador`; esconder **e** bloquear.
- [x] **P0-07** Modelo de folha com `period` (AAAA-MM); unicidade `(employeeId, period)`; impedir duplicados.
- [x] **P0-08** Imutabilidade do histórico: alterações salariais não reescrevem períodos pagos/fechados.
- [~] **P0-09** Corrigir Frequência: validação por estado, atraso automático, sem duplicados por pessoa/dia. Turnos nocturnos continuam por tratar (Fase 1).
- [~] **P0-10** Integridade referencial: `employeeId` em frequência e licenças; cascatas e e-mail único por tenant. Relações de organização ainda por nome (Fase 1).
- [ ] **P0-11** Configurar ESLint e adicionar `typecheck` + `lint` ao CI.
- [~] **P0-12** Erros de persistência e regras de negócio passam a ser devolvidos e mostrados (sem falsos “sucesso”). Falta error boundary global.

**Critério de saída:** criar/editar/eliminar em qualquer módulo sobrevive a navegação e refresh (web com backend, desktop com SQLite); dashboard só mostra dados reais; um colaborador não consegue executar acções de RH.

#### Estado da implementação (Fase 0, primeira iteração)

Implementado:

- **Store único** (`src/store/hr.tsx`) para funcionários, folha, frequência, licenças, escalas, eventos, departamentos, cargos, configurações e atividade. Todas as acções devolvem `{ ok, error?, id? }`.
- **Snapshot persistido** (`src/lib/db/snapshot.ts`, versão 4) em `localStorage`, escrito a cada alteração. No desktop, se não existir snapshot, hidrata do SQLite; funcionários e folha continuam espelhados no SQLite (migração `0002_payroll_period.sql`: `period`, `paid_at` e índices).
- **IDs estáveis** (`newId()`), sem contadores `nextId`/`Math.max`; `employeeId` em frequência e licenças.
- **Folha**: `period` (AAAA-MM), um lançamento por funcionário/período, selector e filtro de período, bloqueio de edição/eliminação de lançamentos `Pago`, `paidAt` imutável e propagação salarial apenas para lançamentos em aberto.
- **Frequência**: colaborador escolhido por ID, validação por estado (entrada obrigatória só em presença/atraso), atraso automático acima de 08:10, bloqueio de duplicados pessoa/dia.
- **Licenças**: pedido por ID, validação de datas e conflitos, decisão que cria/remove registos de férias na frequência, eliminação com limpeza.
- **Organização**: contadores de departamentos/cargos derivados; renomear departamento/cargo propaga para funcionários, folha, frequência e licenças; e-mail único; eliminação bloqueada quando há dependências ou folha paga.
- **Escalas e eventos**: participantes/colaboradores reais por ID; cobertura derivada.
- **Dashboard**: KPIs, tendência de 6 meses, distribuição por departamento, atividade e pedidos derivados do store, com estados vazios.
- **Header**: notificações derivadas de atrasos/ausências de hoje, licenças pendentes, folha pendente e atividade recente; clique navega para o módulo.
- **Configurações**: dados da empresa persistidos, incluindo logótipo (upload local até 1 MB), cidade/país/sector/dimensão. Alteração de palavra-passe assume explicitamente que só estará disponível com autenticação (Fase 1).
- **Verificação**: `npm run build` (`tsc && vite build`) passa.

Ainda em falta nesta fase: routing real, autenticação/RBAC, error boundary, ESLint/CI, ligação do adaptador Appwrite, exportações CSV reais, paginação real, testes automatizados e tratamento de turnos nocturnos.


### Fase 1 — Coerência operacional (8–10 dias)

Objectivo: os módulos passam a falar a mesma língua.

- [x] Funcionários: selects alimentados por Departamentos/Cargos reais; contadores derivados; e-mail único; validação de NIF/telefone.
- [x] Ficha 360° com tabs para Resumo, Jornada, Ausências e Remuneração (Documentos fica para a fase de documentos).
- [~] Licenças: saldos, conflitos, anexos, motivo de decisão obrigatório e efeitos automáticos na frequência; inbox no módulo Aprovações. Falta calendário de equipa.
- [~] Frequência: escala esperada do dia a partir de escalas + roster + férias aprovadas; atraso automático pela tolerância da escala; correcções por edição. Falta fecho mensal.
- [x] Escalas: templates com horários/pausa/tolerância/cobertura + atribuição pessoa/dia (roster) e comparação necessário vs. alocado.
- [x] Folha: selector de período, geração automática, horas extra/faltas, revisão, aprovação, pagamento, lock e exportação CSV.
- [x] Inbox unificado de aprovações (férias + folha + pontos por justificar).
- [~] Exportação CSV real nas listas de funcionários, folha, licenças, frequência, escalas, cargos, departamentos e eventos. A paginação continua estática.
- [ ] Componentes partilhados: `DataTable`, `FilterBar`, `Toast`, `ConfirmDialog`, `EmptyState` (eliminar ~8 duplicações).
- [~] Configurações: empresa (AOA/Angola) e política de férias parametrizável; exportação de backup JSON. Falta gestão de utilizadores/permissões (depende de autenticação).

**Critério de saída:** contratar → registar ponto → pedir/aprovar férias → fechar folha funciona de ponta a ponta, sem reintroduzir dados.

#### Estado da implementação (Fase 1, primeira iteração)

Implementado:

- **Funcionários**: `employeeNumber` legível (RH-0001), NIF angolano (9 dígitos) e telefone validados, e-mail único também no store; ficha reorganizada em tabs Resumo · Jornada · Ausências · Remuneração, com saldo de férias, histórico de ponto e histórico de folha.
- **Licenças**: `days`/`workingDays` calculados; saldo anual por colaborador (política em Configurações, 22 dias por omissão); validação de saldo e sobreposição; decisão com motivo obrigatório e `decisionNote`; anexo por referência; efeitos automáticos na frequência.
- **Escalas**: horário de início/fim, pausa, tolerância e cobertura necessária; `shift_assignments` (pessoa/dia) com detecção de duplicados e conflitos entre escalas; roster com cobertura vs. necessário; eliminação em cascata.
- **Frequência**: painel “Escala esperada” do dia (template + roster + férias aprovadas), com lista de pessoas por registar e ação rápida de registo; atraso calculado pela hora de início e tolerância da escala; vista por omissão do dia.
- **Folha**: fluxo `Rascunho → Em revisão → Aprovado → Pago → Fechado`; geração automática por período para colaboradores ativos; horas extra e desconto por faltas não justificadas; edição/eliminação apenas em rascunho/revisão; lock em aprovado/pago/fechado; salário só propaga para lançamentos em aberto.
- **Aprovações**: nova rota `#/approvals` com fila de férias, folha do mês e pontos por justificar.
- **Exportação**: CSV real em 8 listas (funcionários, folha, licenças, frequência, escalas, cargos, departamentos, eventos).
- **Configurações**: política de dias de férias por ano e exportação de backup JSON; resumo do volume de dados local.
- **Persistência**: snapshot v5 com migração automática de v4 (mantém dados existentes); migração SQLite `0003_phase1_columns.sql` para número/NIF e colunas do fluxo de folha.
- **Autenticação**: ecrãs de início de sessão, criação de conta e recuperação de palavra-passe. A conta é sempre de empresa (nome, NIF e e-mail institucional) e, por agora, sem distinção entre gestor de RH e funcionário. Com `VITE_APPWRITE_ENDPOINT` e `VITE_APPWRITE_PROJECT_ID` definidos, usa o Appwrite Auth (contas sincronizadas entre dispositivos e código de recuperação de 6 dígitos enviado por e-mail); sem configuração, funciona localmente com hash + salt e mantém o modo demonstração até existir a primeira conta.
- **Isolamento por empresa**: cada conta grava o snapshot e o `tenant_id` do SQLite sob a sua própria chave; uma segunda conta no mesmo dispositivo começa vazia e nunca vê dados de outra empresa. O snapshot antigo (formato de empresa única) é migrado uma única vez para a primeira conta que iniciar sessão.
- **Verificação**: `npm run build` (`tsc && vite build`) passa.

Ainda em falta na Fase 1: calendário de equipa nas ausências, fecho mensal da frequência, paginação/virtualização real, extração dos componentes partilhados e gestão de utilizadores/permissões.

### Fase 2 — Experiência do gestor de RH (8–10 dias)

Objectivo: o produto passa a poupar tempo, não apenas a guardar dados.

- [ ] Dashboard “Hoje” com fila de acções, pessoas fora, alertas e KPIs clicáveis.
- [ ] Notificações geradas por eventos, com deep link e estado lido persistido.
- [ ] Acções em massa e vistas guardadas.
- [ ] Pesquisa global + atalhos de teclado.
- [ ] Relatórios: headcount, rotatividade, absentismo, saldo de férias, custo de folha por departamento.
- [ ] Onboarding/offboarding com checklists.
- [ ] Alertas de contrato, período experimental e documentos.
- [ ] UX offline: estado, pendentes, última sincronização, “sincronizar agora”.
- [ ] Responsividade/mobile (drawer, tabelas adaptadas).
- [ ] Auditoria visível na ficha e nos pedidos.

**Critério de saída:** um gestor consegue despachar as tarefas do dia sem sair do dashboard e sem consultar folhas de cálculo.

### Fase 3 — Produção (8–10 dias)

Objectivo: confiança, segurança e operação.

- [ ] Vitest para regras de domínio (dias úteis, saldos, líquido, overtime, conflitos).
- [ ] Testes de integração dos repositórios (SQLite real / adaptador web).
- [ ] Playwright para 8–10 fluxos críticos.
- [ ] CI: `typecheck`, `lint`, `test`, `build` em cada PR.
- [ ] RBAC no servidor, tokens no keychain, encriptação local, backups.
- [ ] Auditoria server-side de acções sensíveis.
- [ ] Code splitting (login, recharts, módulos), lazy routes.
- [ ] Migrações versionadas e estratégia de reset/migração de mocks.
- [ ] Observabilidade (erros, sync, performance) e auto-update.
- [ ] Revisão legal: protecção de dados (Lei 22/11), retenção, consentimento, regras laborais/fiscais angolanas.

**Critério de saída:** build assinado, testes verdes, restauro de backup testado, zero P0/P1 abertos.

### 10.1 Roadmap 30 / 60 / 90 dias

| Janela | Entrega |
|---|---|
| **30 dias** | Fase 0 concluída: verdade dos dados, persistência, auth, RBAC, folha com período, frequência corrigida. |
| **60 dias** | Fase 1 concluída: fluxo contratar → ponto → férias → folha; exportações; configurações. |
| **90 dias** | Fase 2 + início da Fase 3: dashboard accionável, relatórios, notificações, testes e hardening. |

---

## 11. Backlog priorizado (top 20)

| Prioridade | Item | Tipo | Impacto | Esforço | Fase |
|---|---|---|---|---|---|
| 1 | Store único para todas as entidades | Arquitectura | Crítico | M | 0 |
| 2 | Persistência web (Appwrite) + desktop para todos os módulos | Dados | Crítico | M | 0 |
| 3 | Dashboard sem dados fictícios | Confiança | Crítico | S | 0 |
| 4 | Auth real + RBAC | Segurança | Crítico | M | 0 |
| 5 | Folha com período e unicidade | Integridade | Crítico | M | 0 |
| 6 | Imutabilidade de períodos pagos | Integridade | Crítico | S | 0 |
| 7 | Frequência com validação/atraso/duplicados | Operação | Alto | M | 0 |
| 8 | Relações por `employeeId` em todos os módulos | Integridade | Alto | M | 0 |
| 9 | Routing + navegação coerente | UX | Alto | S | 0 |
| 10 | Selects de departamentos/cargos reais | UX | Alto | S | 1 |
| 11 | Aprovação de férias com efeitos | Operação | Alto | M | 1 |
| 12 | Saldos e conflitos de férias | Operação | Alto | M | 1 |
| 13 | Roster de escalas | Operação | Alto | M | 1 |
| 14 | Geração/ revisão/ fecho de folha | Operação | Alto | G | 1 |
| 15 | Inbox unificado de aprovações | UX | Alto | M | 1 |
| 16 | Exportação CSV/PDF | Operação | Médio | S | 1 |
| 17 | Componentes `DataTable`/`Toast` partilhados | Qualidade | Médio | S | 1 |
| 18 | Dashboard “Hoje” accionável | UX | Alto | M | 2 |
| 19 | Notificações reais com deep link | UX | Médio | M | 2 |
| 20 | Testes + CI | Qualidade | Alto | M | 3 |

---

## 12. Arquitectura e modelo de dados alvo

### 12.1 Frontend

- **Routing** com URLs reais (`/employees/:id`, `/payroll/2026-11`), deep links e back do browser.
- **Estado de servidor** com cache/query (ex.: TanStack Query) e **estado de UI** separado.
- **Serviços de domínio** por entidade; os componentes não conhecem SQLite/Appwrite.
- **Selectors derivados** para dashboard, contadores e relatórios.
- **Validação** partilhada (ex.: Zod) entre formulário e serviço.
- **Máquinas de estado** explícitas para licenças e folha.

### 12.2 Modelo mínimo a acrescentar

| Entidade | Campos em falta críticos |
|---|---|
| `employees` | `manager_id`, `department_id`, `role_id`, `employee_number`, `termination_date`, `probation_end`, `cost_center`, `iban` (se necessário). |
| `payroll_entries` | `period`, `status` com máquina de estados, `paid_at`, `approved_by`, `locked_at`, `overtime`, `absence_deductions`, `employer_costs`, `payslip_id`. |
| `leave_requests` | `employee_id`, `days`, `working_days`, `balance_before/after`, `decided_by`, `decided_at`, `decision_note`, `attachment_id`, `half_day`. |
| `attendance` | `employee_id`, `shift_id`, `expected_in/out`, `actual_in/out`, `late_minutes`, `overtime_minutes`, `source`, `approved_by`, `period`. |
| `shifts` | `start_time`, `end_time`, `break_minutes`, `tolerance_minutes`, `night_premium`, `required_headcount`. |
| `shift_assignments` | `employee_id`, `shift_id`, `date`, `status`. |
| `events` | `event_id`, `employee_id` (participantes), `rsvp`, `training_id`, `certificate_expiry`. |
| `documents` | `employee_id`, `type`, `expiry`, `file_id`, `status`. |
| `audit_log` | `actor_id`, `action`, `entity`, `entity_id`, `before`, `after`, `at`. |

### 12.3 Integridade

- Chaves estrangeiras por ID, nunca por nome.
- Unicidade por tenant: `(tenant_id, email)` em funcionários; `(tenant_id, period, employee_id)` em folha; `(tenant_id, name)` em departamentos/cargos.
- Contadores sempre derivados (`COUNT`/`JOIN`), nunca guardados.
- Soft delete + tombstone em todas as entidades sincronizáveis.
- Transacções para escrita + outbox.
- Sync por cursor `seq`, não por timestamp; resolução de conflitos documentada.

---

## 13. Plano de testes

### 13.1 Pirâmide

| Nível | Ferramenta | Cobertura mínima |
|---|---|---|
| Unitário | Vitest | Dias úteis/feriados, saldo de férias, líquido, overtime, atraso, conflitos, transições de estado. |
| Integração | Vitest + SQLite real / mock Appwrite | CRUD, unicidade, cascata, soft delete, outbox, período bloqueado. |
| E2E | Playwright | Login/RBAC, contratar, ponto, férias, folha, exportação, offline. |

### 13.2 Casos E2E obrigatórios

1. Admin cria funcionário → aparece em todos os selects → cria ponto → aprova férias → fecha folha.
2. Colaborador entra → não vê folha nem consegue chamar acções de RH.
3. Refresh web → dados mantidos.
4. Duplicar folha do mesmo período → bloqueado.
5. Editar salário após pagamento → período bloqueado, histórico intacto.
6. Aprovar férias sobrepostas → bloqueado com explicação.
7. Registar ausência sem hora → permitido; presença sem hora → bloqueado.
8. Exportar lista → ficheiro com conteúdo correcto.
9. Falha de rede ao gravar → mensagem de erro e retry; sem falso sucesso.
10. Desktop offline → cria dados → volta online → sincroniza.

### 13.3 Critério de “pronto” (Definition of Done)

- Comportamento coberto por teste (unitário ou E2E) quando é regra de negócio.
- Sem `MOCK_*` no componente.
- Estados de loading/erro/vazio.
- Auditoria para acções sensíveis.
- Acessibilidade: teclado, labels, foco no diálogo.
- Revisão de copy em pt-AO.

---

## 14. Riscos e decisões pendentes

| Risco / decisão | Impacto | Recomendação |
|---|---|---|
| Backend definitivo (Appwrite vs. outro) | Bloqueia sync web | Decidir na Fase 0; o adaptador já existe, mas não está ligado. |
| Folha offline vs. online-only | Conflitos e compliance | **Online-only ou servidor autoritativo** para aprovação/pagamento. |
| Regras fiscais e laborais (INSS/IRT, férias, feriados) | Cálculos errados | Parametrizar e validar com contabilista; não hardcode. |
| Multi-tenant | Isolamento | Manter `tenant_id` + BD por tenant no desktop + RLS no servidor. |
| Dados pessoais (Lei 22/11) | Legal | Minimização, retenção, consentimento, cifra e auditoria. |
| Migração dos mocks | Dados reais | Reset controlado na primeira execução ou script de mapeamento nome→ID. |
| Dependência de um único developer | Continuidade | Documentar ADRs, testes e CI desde a Fase 0. |

---

## 15. Conclusão

O Kima RH não precisa de ser reescrito. Precisa de **deixar de simular** e de **ligar o que já existe**:

1. uma fonte de verdade para pessoas e organização;
2. persistência em todas as entidades e nas duas plataformas;
3. um modelo de tempo (frequência + escalas + ausências) que alimenta a folha;
4. um dashboard que derive tudo e diga ao gestor o que fazer a seguir;
5. autenticação e permissões reais;
6. testes para proteger as regras de negócio.

Feitas as Fases 0 e 1, o produto passa de “demo bonita” a **MVP operacional**. As Fases 2 e 3 transformam-no num produto que um gestor de RH usa todos os dias.

---

## Anexo A — Evidências principais no código (estado no momento da auditoria, antes da Fase 0)

| Tema | Ficheiro:linha |
|---|---|
| Navegação por estado e remontagem | `src/App.tsx:38`, `src/App.tsx:104-121` |
| Admin hardcoded | `src/App.tsx:48`, `src/App.tsx:65` |
| Dashboard fictício | `src/components/Dashboard.tsx:40-55`, `:88-123`, `:232-250`, `:263` |
| Store só com employees/payroll | `src/store/hr.tsx:51-52` |
| Carga apenas no desktop | `src/store/hr.tsx:56-81` |
| Salário reescreve lançamentos | `src/store/hr.tsx:100-108` |
| Folha sem período | `src/mockData.ts:445-457` |
| Duplicado de folha permitido | `src/store/hr.tsx:131-135` |
| Selects de funcionários mock | `src/components/Attendance.tsx:141`, `Leave.tsx:117`, `Events.tsx:223` |
| Selects de departamentos/cargos mock | `src/components/Employees.tsx:202`, `:216` |
| Estados locais | `Attendance.tsx:231`, `Leave.tsx:197`, `Shifts.tsx:207`, `Events.tsx:280`, `Roles.tsx:197`, `Departments.tsx:179` |
| Validação de ponto | `src/components/Attendance.tsx:98-108` |
| Aprovação local de férias | `src/components/Leave.tsx:277-285` |
| Escala sem atribuição | `src/components/Shifts.tsx:278` |
| Contadores estáticos | `Departments.tsx:240`, `Roles.tsx:265` |
| Exportação stub | 7 ecrãs, ex.: `Employees.tsx:776`, `Payroll.tsx:362` |
| Notificações estáticas | `src/components/Header.tsx:31-64` |
| Login simulado | `src/components/Login.tsx:78-82` |
| Configurações sem persistência | `src/components/Settings.tsx:78-100`, `:223-259` |
| Appwrite não ligado ao store | `src/lib/appwrite/hrRepository.ts` (sem import no store) |
| Lint sem configuração | `package.json:9` (não existe `.eslintrc*`/`eslint.config.*`) |
