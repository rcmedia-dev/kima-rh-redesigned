# Kima RH — App do Colaborador (mobile)

Projeto **separado** do desktop do RH. As duas aplicações só partilham a base de
dados **Appwrite** (`kima_rh`); não há código, estado nem ficheiros comuns.

- **Desktop (`../`)** — back-office do RH: colaboradores, folha, aprovações.
- **Mobile (este projeto)** — app do colaborador, empacotada com **Tauri 2**
  para Android e iOS. Sem barra lateral, sem ecrãs de RH.

## O que o colaborador pode fazer

| Ecrã | Funcionalidade | Coleção Appwrite |
| --- | --- | --- |
| Início | Ponto do dia, saldo de férias, horas do mês, próximo pagamento, agenda e comunicados | `attendance_records`, `leave_requests`, `events` |
| Ponto | Registar entrada/saída e consultar histórico | `attendance_records` |
| Férias | Saldo, histórico e novo pedido (vai para o RH aprovar) | `leave_requests` |
| Recibos | Consultar e descarregar recibos | `payroll_entries` |
| Perfil | Dados pessoais, preferências e terminar sessão | `employees` |

A conta é ligada ao colaborador pelo **e-mail** (ou nome) em `employees`; o
`tenantId` é o ID da equipa Appwrite (`VITE_DEFAULT_TENANT_ID`).

## Configuração

```bash
cp .env.example .env
# preencha VITE_APPWRITE_ENDPOINT, VITE_APPWRITE_PROJECT_ID e VITE_DEFAULT_TENANT_ID
npm install
```

O provisionamento da base de dados é feito no projeto do desktop:

```bash
cd ..
npm run db:setup
```

Esse script cria também as coleções usadas por este app: `attendance_records`,
`leave_requests` e `events`.

No console do Appwrite (mesmo projeto do desktop) é ainda necessário:

1. Ativar o método de autenticação **Email/Password**.
2. Adicionar cada colaborador à equipa da empresa (`kima-demo`), porque as
   permissões dos documentos são atribuídas a `team:<id>`.
3. Registar os domínios do webview Tauri como *Web platform*: `tauri.localhost`
   (Android) e `localhost` (preview no computador). Sem isto o Appwrite recusa
   os pedidos com erro de origem.
4. Criar a conta Appwrite de cada colaborador com o **mesmo e-mail** do registo
   em `employees` — é assim que a conta é ligada ao colaborador.

## Desenvolvimento

```bash
npm run dev          # UI no browser (http://localhost:5174)
npm run tauri dev    # janela Tauri no computador (preview do layout)
```

## Android

Pré-requisitos: Android Studio com SDK + NDK, Java 17 e `ANDROID_HOME`/
`NDK_HOME` definidos. Depois, uma única vez:

```bash
npm run tauri android init
```

E a partir daí:

```bash
npm run android:dev      # dispositivo/emulador ligado por USB
npm run android:build    # APK/AAB de release
```

## iOS

Pré-requisitos: macOS com Xcode e CocoaPods. Uma única vez:

```bash
npm run tauri ios init
```

Depois:

```bash
npm run ios:dev
npm run ios:build
```

## Segurança

- O app usa **apenas** a sessão do colaborador (Appwrite Auth). Não existe API
  key no cliente.
- O acesso aos documentos é limitado à equipa da empresa (`Role.team`), tal
  como no desktop. Um colaborador só vê os seus registos porque a UI pede
  apenas o seu `employeeId`, mas o modelo de permissões é o da equipa.
- `tenantId` e endpoints vêm de variáveis `VITE_*` no momento do build.

## Estrutura

```
src/
  App.tsx                    sessão + entrada no portal
  screens/Login.tsx          início de sessão
  components/                ecrãs do portal (Início, Ponto, Férias, Recibos, Perfil)
  lib/appwrite/              cliente, autenticação e repositório da BD partilhada
  lib/usePortal.ts           carregamento + ações (ponto, pedido de férias)
  lib/types.ts               modelo de domínio (espelha os documentos Appwrite)
src-tauri/                   Tauri 2 (desktop preview, Android, iOS)
docs/design-system/          referência visual do portal
```

## Notificações push (OneSignal)

As notificações chegam com a app fechada e abrem a app ao tocar.

1. **OneSignal** — crie uma app Android no painel com o package
   `com.kima.rh.colaborador` e copie o **App ID**.
2. Coloque o App ID em `src-tauri/gen/android/gradle.properties`:

   ```properties
   onesignalAppId=SEU_APP_ID
   ```

   (ou exporte `ONESIGNAL_APP_ID` ao compilar). Sem este valor o SDK não
   arranca e a app continua a funcionar normalmente.
3. **Função Appwrite** — crie uma Function com o código de
   `functions/push-notify` e estas variáveis de ambiente:

   - `ONESIGNAL_APP_ID`
   - `ONESIGNAL_REST_API_KEY` (REST API Key do painel OneSignal)

   Ligue os eventos:

   - `databases.*.collections.leave_requests.documents.*.update`
   - `databases.*.collections.circulars.documents.*.create`
   - `databases.*.collections.events.documents.*.create`

   A Function precisa de leitura na coleção `employees` (API key do runtime).

Ao entrar, a app chama `OneSignal.login(userId)` com o ID de utilizador do
Appwrite — o mesmo guardado em `employees.accountUserId`. É por esse
identificador que a função envia o push ao colaborador certo.
