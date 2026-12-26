# Plano de Redesign — Impluvium (HeroUI v3 + Tailwind v4)

> Documento vivo de arquitetura, inventário e checkpoints do redesign visual do Impluvium.
> **Identidade preservada:** apenas a cor da marca (`#e4ad1c` claro, `#f2c44d` escuro, texto sobre a marca `#1a1506`).

---

## 1. Stack e Decisões do HeroUI v3

Fonte: `node_modules/@heroui/styles/README.md`, `node_modules/@heroui/react/docs/guides/quick-start.md`, `node_modules/@heroui/react/docs/guides/dark-mode.md`.

### Ordem de importação CSS
No arquivo CSS principal (`src/styles/app.css`, futuro `src/styles/index.css`):
```css
@import "tailwindcss";
@import "@heroui/styles";
```
> **Regra:** `@import "tailwindcss";` **sempre** vem antes de `@import "@heroui/styles";`.

### Tematização e Tokens da Marca
HeroUI v3 usa variáveis CSS nativas (sem necessidade de `HeroUIProvider`):
- **Modo claro (`:root`):**
  - `--accent: #e4ad1c;`
  - `--accent-foreground: #1a1506;`
  - `--focus: #e4ad1c;`
- **Modo escuro (`.dark` ou `[data-theme="dark"]`):**
  - `--accent: #f2c44d;`
  - `--accent-foreground: #1a1506;`
  - `--focus: #f2c44d;`
- **Tokens base do HeroUI v3 (`node_modules/@heroui/styles/dist/themes/default/variables.css`):** `--background`, `--foreground`, `--surface`, `--surface-foreground`, `--surface-secondary`, `--surface-tertiary`, `--overlay`, `--overlay-foreground`, `--muted`, `--default`, `--border`, `--separator`, `--field-background`, `--field-foreground`, `--field-placeholder`, `--field-border`, `--success`, `--warning`, `--danger`, `--radius`, `--field-radius`, `--surface-shadow`, `--overlay-shadow`, `--field-shadow`, `--segment`, `--backdrop`. (Nota: o arquivo de variáveis fica em `dist/themes/default/variables.css`, dentro de `@layer base`, usando `.dark, [data-theme="dark"]` e `.light, [data-theme="light"]`).

### Ativação do Dark Mode
HeroUI v3 é **CSS-driven** (sem provider): responde automaticamente à classe `.dark` ou atributo `[data-theme="dark"]` no elemento `<html>`, com `bg-background text-foreground` no shell.

### Componentes Disponíveis (`@heroui/react@3.2.9`) e Padrão de Composição v3
Todos os componentes v3 usam **React Aria** (`onPress` em vez de `onClick` nos botões/triggers, `isOpen`/`onOpenChange` em overlays) e **composição composta**:
- **Layout / Superfície:** `Card` (`Card.Header`, `Card.Title`, `Card.Description`, `Card.Content`, `Card.Footer`), `Surface`, `Separator`, `ScrollShadow`, `Accordion`, `Disclosure`
- **Overlays:** `Modal` (`Modal.Backdrop`, `Modal.Container`, `Modal.Dialog`, `Modal.Header`, `Modal.Heading`, `Modal.Body`, `Modal.Footer`, `Modal.CloseTrigger`), `Drawer` (`Drawer.Backdrop`, `Drawer.Content`, ...), `AlertDialog`, `Popover`, `Tooltip`, `Dropdown` (`Dropdown.Trigger`, `Dropdown.Popover`, `Dropdown.Menu`, `Dropdown.Item`)
- **Navegação / Seleção:** `Tabs` (`Tabs.List`, `Tabs.Tab`, `Tabs.Indicator`, `Tabs.Panel`), `Select`, `ComboBox`, `ListBox`, `Breadcrumbs`, `Pagination`
- **Inputs / Formulários:** `Button`, `ButtonGroup`, `CloseButton`, `ToggleButton`, `ToggleButtonGroup`, `TextField`, `Input`, `InputGroup`, `TextArea`, `SearchField`, `NumberField`, `DateField`, `DatePicker`, `DateRangePicker`, `TimeField`, `Checkbox`, `CheckboxGroup`, `RadioGroup`, `Switch`, `Slider`, `Form`, `Fieldset`, `Label`, `Description`, `FieldError`
- **Feedback / Dados:** `Chip`, `Badge`, `Avatar`, `AvatarGroup`, `Alert`, `Toast`, `Spinner`, `Skeleton`, `ProgressBar`, `ProgressCircle`, `Meter`, `Table`, `Kbd`, `Link`

---

## 2. Inventário do Legado

### (a) Famílias de classes em `src/styles/app.css`
- **Total:** `9.271` linhas | `801` classes únicas.
- **Principais prefixos:**
  - `cal-*` (`137` classes) — `CalendarModule.tsx`, `MonthView.tsx`, `QuickEventPopover.tsx`
  - `mood-*` (`99` classes) — `MoodModule.tsx`, `EmotionWheel.tsx`
  - `finance-*` (`90` classes) — `FinanceModule.tsx`
  - `skiff-*` (`60` classes) — `MailModule.tsx`
  - `task-*` (`48` classes) — `PriorityModule.tsx`, `TaskDetailDialog.tsx`
  - `hub-*` (`46` classes) — `App.tsx` (casca: navbar, rail, viewport)
  - `apple-*` (`46` classes) — `ClockModule.tsx`
  - `schedule-*` (`33` classes) — `DaySchedule.tsx`
  - `sched-*` (`29` classes) — `SchedulePicker.tsx`, `ScheduleDialog.tsx`
  - `home-*` (`27` classes) — `HubDashboard.tsx`
  - `login-*` (`20` classes) — `LoginScreen.tsx`
  - `sidebar-*` (`15` classes) — `PriorityModule.tsx`, `App.tsx`
  - `quick-*` (`11` classes) + `qa-*` (`9`) — `QuickAddDialog.tsx`
  - `mini-*` (`8`), `legal-*` (`8`), `create-*` (`7`), `event-*` (`7`), `notes-*` (`7`), `tier-*` (`5`), `dialog-*` (`5`), `location-*` (`5`), `page-*` (`4`), `composer-*` (`4`), `notion-*` (`4`)

### (b) Contagem de `style={{}}` inline por arquivo
| Arquivo | Ocorrências |
|---|---:|
| `src/modules/finance/FinanceModule.tsx` | 37 |
| `src/modules/priority/PriorityModule.tsx` | 34 |
| `src/components/EventInspectorPanel.tsx` | 29 |
| `src/components/EventDialog.tsx` | 23 |
| `src/components/SettingsDialog.tsx` | 19 |
| `src/modules/calendar/CalendarModule.tsx` | 16 |
| `src/components/TaskDetailDialog.tsx` | 11 |
| `src/components/SchedulePicker.tsx` | 10 |
| `src/modules/clock/ClockModule.tsx` | 10 |
| `src/modules/mood/MoodModule.tsx` | 9 |
| `src/components/DaySchedule.tsx` | 6 |
| `src/components/EmotionWheel.tsx` | 6 |
| `src/modules/mail/MailModule.tsx` | 6 |
| `src/components/CategoryDialog.tsx` | 5 |
| `src/components/QuickAddDialog.tsx` | 5 |
| `src/modules/hub/HubDashboard.tsx` | 5 |
| `src/components/FilterDialog.tsx` | 3 |
| `src/components/LoginScreen.tsx` | 3 |
| `src/main.tsx` | 3 |
| `src/modules/focus/FocusModule.tsx` | 3 |
| `src/App.tsx` | 2 |
| `src/components/LabelDialog.tsx` | 2 |
| `src/modules/calendar/MonthView.tsx` | 2 |
| `src/components/ImpluviumLogo.tsx` | 1 |
| `src/components/ScheduleDialog.tsx` | 1 |
| `src/modules/calendar/QuickEventPopover.tsx` | 1 |

### (c) Usos de `src/components/ui/*` (Shadcn — a remover na limpeza)
- `src/components/ui/dialog.tsx:5` → `Button`
- `src/modules/calendar/CalendarModule.tsx:28` → `Button`
- `src/modules/hub/HubDashboard.tsx:30` → `Button`
- `src/modules/notes/NotesModule.tsx:4` → `Button`
- `src/modules/priority/PriorityModule.tsx:39` → `Button`

### (d) Estrutura da Casca em `src/App.tsx`
- **Banners de estado:** `googleReconnectRequired` (`L362`, render `L1744`), `cloudStatus === 'setup-needed'` (`L436`, render `L1770`)
- **Navbar superior (`.hub-navbar`):** `L1587-L1665` (botão menu mobile, marca `ImpluviumLogo`, usuário, toggle de tema, relógio em tempo real, logout)
- **Rail / Sidebar lateral:** `L1667-L1742` (navegação entre os 9 módulos, botão `+` de criação rápida, configurações)
- **Viewport principal (`.hub-viewport`):** `L1743-L2010` (renderiza o módulo ativo)
- **Modais globais:**
  - Modal de escolha (`Nova Tarefa` / `Novo Evento`): `L2014-L2070`
  - `QuickAddDialog`: `L2072`
  - `EventDialog`: `L2084`
  - `SettingsDialog`: `L2093`
  - `FilterDialog`: `L2129`
  - `LabelDialog`: `L2141`
  - `CategoryDialog`: `L2151`
  - `TaskDetailDialog`: `L2162`

---

## 3. Mapa "Componente Atual → HeroUI v3"

| Atual (Legado / Shadcn) | HeroUI v3 |
|---|---|
| `.btn`, `.btn-primary`, `.icon-btn`, Shadcn `Button` | `Button` (`variant="primary" \| "secondary" \| "ghost" \| "danger"`, `isIconOnly`) |
| `.home-allday-card`, `.finance-card`, `.mood-card`, `.clock-card`, `.focus-card` | `Card` (`Card.Header`, `Card.Content`, `Card.Footer`) |
| `.modal-card`, `.dialog-card`, `.create-choice-modal` | `Modal` (`Modal.Backdrop`, `Modal.Container`, `Modal.Dialog`) |
| Painéis laterais mobile / inspetores | `Drawer` / `Sheet` |
| Abas segmentadas (`.apple-segmented`, `.mood-subtabs`) | `Tabs` (`Tabs.List`, `Tabs.Tab`, `Tabs.Indicator`, `Tabs.Panel`) |
| `<select>` nativo | `Select` (`Select.Trigger`, `Select.Popover`, `ListBox`) |
| `<input>` / `<textarea>` | `TextField` + `Input` / `TextArea` / `SearchField` |
| `.notion-toggle-switch` | `Switch` |
| Badges / pills de status / prioridade | `Chip` / `Badge` |
| `.cloud-sync-banner` | `Alert` (`Alert.Indicator`, `Alert.Content`, `Alert.Title`) |
| Toasts | `Toast` |
| Avatares (`AvatarImg`) | `Avatar` |
| Dicas de atalho (`T`, `D`, `W`, `M`, `C`, `Q`) | `Kbd` |
| Divisórias | `Separator` |
| Estados de carregamento | `Skeleton` / `Spinner` |
| Barras de progresso (Foco / Finanças) | `ProgressBar` |

---

## 4. Ordem de Migração e Estimativa

| Ordem | Alvo | Tamanho | Risco |
|---:|---|---|---|
| 1 | Fundação (`app.css` + `@heroui/styles` + tokens `#e4ad1c`/`#f2c44d` + dark mode + Geist) | Pequeno | Baixo |
| 2 | Shell (`App.tsx`: navbar, rail/sidebar, banners `Alert`, modal de escolha, `LoginScreen`) | Médio | Médio |
| 3 | Hub (`HubDashboard.tsx` + `DaySchedule.tsx` + `EventDetailCard.tsx`) | Médio | Médio |
| 4 | UI Compartilhada (`SettingsDialog`, `QuickAddDialog`, `EventDialog`, `TaskDetailDialog`, `Filter/Label/Category/ScheduleDialog`, `SchedulePicker`) | Grande | Médio |
| 5 | `NotesModule` + `FocusModule` | Pequeno | Baixo |
| 6 | `ClockModule` | Médio | Baixo |
| 7 | `PriorityModule` | Grande | Médio |
| 8 | `MailModule` | Grande | Médio |
| 9 | `MoodModule` + `EmotionWheel` | Grande | Médio |
| 10 | `CalendarModule` + `MonthView` + `QuickEventPopover` + `EventInspectorPanel` | Muito Grande | Alto |
| 11 | `FinanceModule` | Muito Grande | Alto |
| 12 | Limpeza (remover `src/components/ui/*`, dependências shadcn/radix não usadas e CSS legado de `app.css`) | Médio | Médio |

---

## 5. Checkpoints (1 por prompt)

- [x] **01 — Fundação:** `@import "@heroui/styles"` após `@import "tailwindcss"`, tokens `--accent` (`#e4ad1c` / `#f2c44d` / `#1a1506`), neutros quentes, dark mode unificado (`dark` + `data-theme="dark"` + `public/theme-init.js`), Geist font, `src/lib/utils.ts` (`clsx` + `tailwind-merge`), `ErrorBoundary` migrado e `LEGACY BRIDGE` em `src/styles/app.css`.
  - *Decisões:* `--background` claro `#faf8f4` / escuro `#171411`, `--surface` `#ffffff` / `#201c17`, `--surface-secondary` `#f3efe7` / `#28231d`, `--surface-tertiary` `#ebe5d9` / `#312b24`, `--overlay` `#ffffff` / `#26211b`, `--radius: 0.75rem`, `--field-radius: 0.875rem`, `--warning: #d96b1f` / `#ee7d2d`, fonte `Geist Variable`.
  - *Nota de testes:* `npm test` apresentou 2 falhas pré-existentes em `tests/priority.test.ts` (confirmadas via `git stash` como pré-existentes, fora de escopo do redesign).
- [x] **02 — Shell (`App.tsx` + `LoginScreen`):** casca extraída para `src/components/shell/` (`AppShell`, `Sidebar`, `TopBar`, `MobileNav`, `SyncBanners`, `CreateChoiceModal`, `CommandPalette`, `ThemeSwitcher`), `registry.ts` enriquecido com `group`/`icon`/`shortLabel`, `LoginScreen.tsx` redesenhado em 2 colunas e regras órfãs `.hub-shell`/`.hub-navbar*` removidas de `app.css`.
  - *Decisões:* Sidebar desktop (`lg` ≥ 1024px) recolhível (`264px` expandida / `72px` compacta, chave `impluvium-sidebar-collapsed-v1`); MobileNav fixa (< 1024px) com 4 destinos principais + botão central "Criar" + Drawer "Mais" (`>= 44px` e `safe-area-inset-bottom`); atalhos `Q` e `Ctrl/Cmd+K`; `.create-choice-backdrop` e `.create-choice-head` mantidos em `app.css` por ainda serem usados em `ClockModule.tsx`.
  - *Componentes HeroUI v3 usados:* `Button`, `Chip`, `Dropdown`, `Avatar`, `Kbd`, `Tooltip`, `Drawer`, `Modal`, `SearchField`, `ListBox`, `Alert`, `Card`, `TextField`, `Input`, `Label`, `Description`, `Separator`, `Link`, `Spinner`.
- [x] **03 — Hub:** `HubDashboard` reescrito do zero em grid bento responsivo (`max-w-[1200px]`, 1 col mobile → 12 cols `lg`) com subcomponentes (`HubHeader`, `NowCard`, `PriorityList`, `AllDayList`, `QuickNotes`, `ModulePulse`); `DaySchedule` e `EventDetailCard` migrados para HeroUI v3 + Tailwind v4 puro.
  - *Tabela Passo 1 (dado → fonte → disponível sem custo?):*
    - Tarefas Ratio (`tasks`, `categories`, `handleToggleComplete`) → `App.tsx` / `usePriorityStore` → **Sim**
    - Notas rápidas (`notes`) → `App.tsx` / `usePriorityStore` → **Sim**
    - Alarmes (`alarms`) → `App.tsx` / `loadAlarmsFromStorage` → **Sim**
    - Humor de hoje (`loadMoodEntries`) → `localStorage` (`impluvium-mood-entries-v1`) → **Sim**
    - Eventos / contas Google (`googleAccounts`, `DaySchedule`, `listCalendarEventsForRange` com cache) → `App.tsx` / `googleCalendar.ts` → **Sim**
    - Sessão de foco ativa → estado interno de `FocusModule` apenas → **Não** (omitido do Hub)
  - *Decisões:* Escala de prioridade no `PriorityList`: alta (`>= 7`) = `danger`, média (`4–6`) = `warning` (laranja-âmbar), baixa (`<= 3`) = `success`, fixo = `surface-tertiary`. `schedule-now-line` e `schedule-now-dot` mantidos em `app.css` por ainda serem usados em `CalendarModule.tsx` (removidos no checkpoint 10). Removidas 400 linhas órfãs da casca + 534 linhas órfãs `home-*`/`schedule-*` de `app.css`.
  - *Componentes HeroUI v3 usados:* `Card`, `Button`, `Chip`, `Checkbox`, `Kbd`, `Drawer`, `Spinner`.
- [x] **04 — UI Compartilhada:**
  - [x] **04 Parte A:** `src/hooks/useIsMobile.ts` (`(max-width: 767px)`), `src/components/dialogs/` (`ResponsiveModal`, `ConfirmDialog`, `FormSection`, `FieldRow`); migrados `QuickAddDialog`, `EventDialog`, `TaskDetailDialog`. Removidas 182 linhas órfãs (`.quick-add*`, `.event-meet*`, `.location-suggestion*`) de `app.css`.
    - *Decisões:* `ResponsiveModal` com `size` (`sm`/`md`/`lg`/`xl`), `desktopPlacement` (`center` | `right` 480px para `TaskDetailDialog`), `mobileVariant` (`sheet` | `full` 94dvh); `<input type="date" | "datetime-local">` mantido estilizado no `EventDialog` para preservar 100% os contratos `startLocal`/`endLocal`. `.qa-chip-btn`/`.qa-num-btn` (usados em `SchedulePicker.tsx`) e `.task-detail-select` (usado em `FinanceModule.tsx`) mantidos por enquanto.
  - [x] **04 Parte B:** Migrados `SchedulePicker` (Popover no desktop / Drawer bottom-sheet no mobile, sem `.sched-*`/`.qa-*`), `ScheduleDialog` (`ResponsiveModal` `sm`), `SettingsDialog` (`ResponsiveModal` `xl` em 2 colunas com toggle de senha, `ConfirmDialog` para desconectar conta Google), `CategoryDialog`, `LabelDialog`, `FilterDialog` (swatches acessíveis `role="radiogroup"` via `--c`), `LegalPages` (`Card` + tipografia confortável), `AvatarImg` (`--sz`) e `ImpluviumLogo` (zero `style={{}}`).
    - *Limpeza:* Removido `src/hooks/useModalDialog.ts` (0 usos); removidos de `src/components/ui/`: `badge`, `card`, `dialog`, `input`, `select`, `separator`, `tabs`, `tooltip`. **Resta apenas** `src/components/ui/button.tsx` (importado por `CalendarModule`, `NotesModule`, `PriorityModule`). Removidas regras órfãs `.sched-*`, `.qa-*`, `.legal-*` de `app.css`.
- [ ] **05 — Notes & Focus:** `NotesModule`, `FocusModule`.
- [ ] **06 — Clock:** `ClockModule`.
- [ ] **07 — Priority (Ratio):** `PriorityModule`.
- [ ] **08 — Mail:** `MailModule`.
- [ ] **09 — Mood:** `MoodModule` + `EmotionWheel`.
- [ ] **10 — Calendar:** `CalendarModule`, `MonthView`, `QuickEventPopover`, `EventInspectorPanel`.
- [ ] **11 — Finance:** `FinanceModule`.
- [ ] **12 — Limpeza:** remover `src/components/ui/*`, pacotes shadcn não utilizados e regras legadas de `src/styles/app.css`.


---

## 6. Auditoria de Dados — Checkpoint 05 (Drive `appDataFolder`)

### (a) Tabela de Dados Atuais
| Dado | Onde vive hoje (`localStorage` / Supabase) | Tipo | Tem `id` / `updatedAt`? |
|---|---|---|---|
| Tarefas do Ratio | `localStorage` (`TASKS_STORAGE_KEY`) | `PriorityTask[]` | Sim (`id`, `createdAt`, `updatedAt` opcional) |
| Filtros do Ratio | `localStorage` (`FILTERS_STORAGE_KEY`) + `ratio_filters` (Supabase) | `PriorityFilter[]` | Tem `id`; falta `updatedAt` |
| Labels do Ratio | `localStorage` (`LABELS_STORAGE_KEY`) + `user_preferences.labels` (Supabase) | `TaskLabel[]` | Tem `id`; falta `updatedAt` |
| Categorias do Ratio | `localStorage` (`CATEGORIES_STORAGE_KEY`) + `user_preferences.categories` (Supabase) | `UserCategory[]` | Tem `id`; falta `updatedAt` |
| Preferências do Ratio (`sortPrefs` / visibilidade) | `localStorage` (`impluvium-ratio-prefs-v1`) + `user_preferences.module_prefs` | `Record<string, unknown>` | Não |
| Notas rápidas | `localStorage` (`NOTES_STORAGE_KEY`) + `quick_notes` (Supabase) | `QuickNote[]` | Sim (`id`, `updatedAt`) |
| Foco (`modulePrefs.focus` / preset / tarefa) | `localStorage` (`impluvium-focus-prefs-v1`) + `user_preferences.module_prefs` | Objeto simples | Não |
| Alarmes / Volume | `localStorage` (`ALARMS_STORAGE_KEY`, `ALARM_VOLUME_KEY`) | `AlarmItem[]` + `number` | `AlarmItem` tem `id`; falta `updatedAt` |
| Finanças (conexões Open Finance, `ignoredTxIds`) | `localStorage` (`impluvium-finance-ignored-tx-v1`) + `open_finance_connections` (Supabase) | `OpenFinanceConnection[]` + `string[]` | Conexões têm `id`, `updatedAt` |
| Credenciais Pluggy / Todoist (`settings`) | `user_preferences` (Supabase) — nunca em `localStorage` | `AppSettings` | Não |
| Humor (entradas, hábitos, config relatório) | `localStorage` (`impluvium-mood-entries-v1`, `impluvium-mood-report-cfg-v1`) | `MoodEntry[]`, `MoodReportConfig` | `MoodEntry` tem `id`, `createdAt` |
| Tema e Módulo ativo | `localStorage` (`calc-prioridade-color-scheme`, `impluvium-active-module-v1`) + `user_preferences.theme` | `'system' \| 'light' \| 'dark'`, `ModuleId` | Não |

### (b) Conta Google Principal e Token do Drive
- **Criação:** no login Supabase (`signInWithGoogleViaSupabase`), `session.provider_token` e `session.provider_refresh_token` alimentam `buildGoogleAccountFromToken` em `App.tsx`. Contas secundárias podem ser adicionadas via fluxo GIS (`connectGoogleAccount`).
- **Token atual do Drive:** `App.tsx` usa `getValidGoogleAccessToken(googleAccounts[0])` (`src/lib/googleCalendar.ts`), que retorna o `accessToken` se `expiresAt - Date.now() > 60_000` ou renova silenciosamente via `/api/google-auth` (`action: 'refresh'`) usando `inFlightRefreshes` (singleton).

### (c) Bug de Corrida Atual em `App.tsx` (~L848-901)
- `driveAppDataLoadedRef.current = primaryAcc.id` é marcado **sincronamente antes** da Promise de `loadFromDriveAppData` resolver.
- Se `notes`/`alarms`/`filters`/`labels`/`categories` mudarem antes do pull terminar (ou se o pull falhar por rede/401), o efeito de `saveToDriveAppData` (debounce 1.5s) vê `driveAppDataLoadedRef.current === primaryAcc.id` e **sobrescreve o arquivo remoto inteiro sem merge**, causando potencial perda de dados entre dispositivos.

### (d) Checkpoint 05 — Motor de Sincronização (`src/lib/cloud/`) — Concluído
- **Arquivos no `appDataFolder`:** `manifest.json`, `ratio.json`, `notes.json`, `focus.json`, `alarms.json`, `finance.json`, `mood.json`, `settings.json`. Envelope padrão: `{ v: 1, updatedAt, deviceId, data }`.
- **API do motor:**
  - `getDataAccount(accounts, sessionEmail)`: seleciona a conta Google da sessão Supabase (ou `accounts[0]`).
  - `useDriveDomain({ domain, account, enabled, state, setState, merge })`: pull inicial antes de marcar `ready`, push com debounce de 2s ignorando hash igual, flush em `visibilitychange=hidden`/`pagehide`, pull em `focus`/`online`/60s.
  - `useCloudStatus()`: estado global `'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'needs-reauth'` + `domainSyncTimes` + `triggerSyncNow()`.
- **Checklist manual de validação:**
  - [ ] Login novo com escopos `drive.appdata` e `tasks` → cria `manifest.json` e arquivos por domínio.
  - [ ] Login existente sem escopo → HTTP 403 `insufficientPermissions` ativa banner `needs-reauth` com texto de permissão e botão Reconectar.
  - [ ] Dois dispositivos editando notas → merge por `updatedAt` preserva edições de ambos.
  - [ ] Offline → Online → alterações em `localStorage` são enviadas ao reconectar.
  - [ ] Configurações → "Apagar meus dados na nuvem" / "Remover cópia antiga do servidor" funcionam via `ConfirmDialog`.

### (e) Correções de Qualidade do Checkpoint 05 — Concluído
- **Reatividade dos domínios (`mood.json`, `finance.json`, `focus.json`):**
  - *Auditoria:* `moodData.ts` e `FinanceModule.tsx` gravavam direto em `localStorage` sem avisar `App.tsx`, e pulls remotos não atualizavam o estado local sem reload. `FocusModule.tsx` já chamava `onPrefsChange`.
  - *Solução:* ponte mínima de eventos `impluvium:local-data-changed` e `impluvium:remote-data-applied` (`detail: { domain }`) entre `useDriveDomain`, `moodData.ts` (flag `emitEvent = false` em writes vindos do remoto), `FinanceModule.tsx` (`ignoredTxIds` agora incluído em `finance.json`), `MoodModule.tsx` e `App.tsx`.
- **Exportação segura:** `"Exportar meus dados (JSON)"` mascara `todoistToken`, `pluggyClientId` e `pluggyClientSecret` por padrão (`***MASKED***`), com `Switch` `"Incluir credenciais no arquivo exportado"` desligado por padrão.
- **Erros de API distintos:** `GoogleApiDisabledError` (HTTP 403 `accessNotConfigured`/`SERVICE_DISABLED`) → estado `'error'` com nome da API em pt-BR (sem pedir reconexão); `GoogleInsufficientScopeError` / 401 persistente → `'needs-reauth'`.
- **Testes:** adicionado teste de `canPushDomain` em `tests/driveMerge.test.ts`. As 2 falhas antigas em `tests/priority.test.ts` eram testes desatualizados (todos os retornos de `parseTaskInput` retornam `detectedInpSubtype: null` e `preset-fixed` não existe mais em `DEFAULT_PRIORITY_FILTERS`); ambos os testes foram atualizados sem alterar a lógica de negócio.


---

## 7. Auditoria de Dados — Checkpoint 06 (Google Tasks & Remoção do Todoist)

### (a) Usos de Todoist encontrados
- `src/lib/todoist.ts` (módulo inteiro — a remover).
- `src/App.tsx`: `syncWithTodoist`, `handleCreateTask`, `handleToggleComplete`, `handleDeleteTask`, `handleSaveTaskDetails`, labels/subtarefas Todoist, `todoistToken`/`todoistProjectId`.
- `src/hooks/usePriorityStore.ts`: `DEFAULT_SETTINGS.todoistToken`, `todoistProjectId`.
- `src/components/SettingsDialog.tsx`: seção "Integração Todoist (Ratio)" e prop `onSyncTodoist`.
- `src/components/TaskDetailDialog.tsx`: comentários Todoist (`fetchTodoistComments`/`createTodoistComment`/`deleteTodoistComment`), `todoistToken`, `toLocalScheduleString`.
- `src/components/LabelDialog.tsx`, `src/components/LoginScreen.tsx`, `src/modules/registry.ts`, `src/modules/priority/PriorityModule.tsx`: rótulos/imports (`toLocalScheduleString`).
- `src/lib/priority.ts`: `todoistId`, `todoistProjectId`, `todoistPriority` (mantido internamente só se `priority.test.ts` precisar; removido de `PriorityTask`).
- `vite.config.ts`: proxy `/api/todoist` (a remover; manter `/api/pluggy`).
- `src/lib/supabaseSync.ts`: leitura legada `todoist_token`/`todoist_project_id` (mantida opcional só para compatibilidade de schema antigo).

### (b) Mapeamento `PriorityTask` ↔ Google Tasks API
| Campo `PriorityTask` | Google Tasks API | Observação |
|---|---|---|
| `title` | `title` | Direto |
| `notes` | `notes` (texto livre) | Truncado se estourar 8.192 chars (meta sempre preservado) |
| `scheduledAt` (data) | `due` (`YYYY-MM-DDT00:00:00.000Z`) | API ignora hora |
| `completed` | `status` (`completed` / `needsAction`) + `completed` | Reabrir envia `status: 'needsAction', completed: null` |
| `parent` (subtarefa) | `parent` | Apenas 1 nível |
| `id` (`rid`), `scheduledAt` (hora), `durationMinutes`, `isRecurring`, `dueString`, `code`, `category`, `categoryId`, `scaleId`, `taskCount`, `labels`, `inpSubtype` | Bloco `[ratio:{...}]` no final de `notes` | Compacto; `rid` usado para deduplicação na migração |

### (c) Limites da API Google Tasks
- `notes`: máximo **8.192 caracteres**.
- Subtarefas: apenas **1 nível** (`parent`).
- `due`: ignora componente de hora (apenas data).

### (d) Checkpoint 06 — Concluído
- **Fonte da verdade no Google Tasks (`src/lib/googleTasks.ts` + `src/App.tsx`):**
  - Paginação completa (`nextPageToken`), `completedMin` (90 dias), `updatedMin` e `showDeleted` para sync incremental.
  - `updateGoogleTask` limpa `due` com `null` e reabre tarefa com `status: 'needsAction', completed: null`.
  - Lista `"RT - Ratio Tasks"` na conta de dados (`getDataAccount(googleAccounts, session?.user?.email)`).
  - Pull automático ao abrir, ao focar a janela e a cada 60s com aba visível (`document.visibilityState === 'visible'`).
  - Atualização otimista com flag `pendingSync?: boolean` em `handleCreateTask`, `handleToggleComplete`, `handleDeleteTask` e `handleSaveTaskDetails`.
  - Erro 403 de escopo insuficiente **não** abre popup: define `googleReconnectReason('scope')` e exibe o banner `needs-reauth`. Erro `SERVICE_DISABLED` / `accessNotConfigured` exibe aviso específico da API.
  - Migração única: tarefas locais sem `googleTaskId` são deduplicadas por `rid` (depois por título normalizado) e vinculadas/criadas no Google Tasks sem perda de dados.
- **Formato do meta `[ratio:{...}]`:**
  - Salvo no final de `notes`: `{"rid","code","category","categoryId","scaleId","inpSubtype","labels","count","scheduledAt","durationMinutes","isRecurring","dueString"}`.
  - Truncamento seguro no limite de 8.192 chars: trunca apenas o texto livre, **nunca** o bloco `[ratio:{...}]`. Leitura retrocompatível com tags antigas sem `rid`.
- **Contrato de `googleTaskId`:**
  - `PriorityTask.googleTaskId` (e `SubtaskItem.googleTaskId`) é o ID canônico para integrações futuras (ex.: módulo Tempo). O título é mantido como snapshot local.
- **Remoção do Todoist:**
  - Apagado `src/lib/todoist.ts` e removido proxy `/api/todoist` de `vite.config.ts` (`/api/pluggy` mantido).
  - Removidos `syncWithTodoist`, `todoistToken`, `todoistProjectId`, `todoistId` de `App.tsx`, `usePriorityStore.ts`, `SettingsDialog.tsx` (substituído por cartão **"Google Tasks (Ratio)"**), `TaskDetailDialog.tsx`, `LabelDialog.tsx`, `LoginScreen.tsx`, `registry.ts` e `PriorityTask`.
  - Etiquetas (`labels`) e categorias vivem exclusivamente no estado local / `ratio.json` (Drive `appDataFolder`) e nos metadados da tarefa.
  - Remanescentes fora do escopo visual/schema: classe CSS `.todoist-check` (em `PriorityModule.tsx`, `TaskDetailDialog.tsx`, `app.css`), colunas legadas `todoist_token`/`todoist_project_id` em `src/lib/supabaseSync.ts` (apenas leitura de migração), e comentários/campo interno `todoistPriority` em `src/lib/priority.ts`.
- **Testes automatizados (`tests/googleTasksMapping.test.ts`):**
  - 6 testes novos (serializar/parse `RatioTaskMeta`, truncamento 8.192 chars preservando meta, tag legada sem `rid`, `toGoogleDueDate`, `priorityTaskToGoogleTaskPatch`, `googleTaskToPriorityTask`).
- **Checklist manual pendente:**
  - [ ] Criar tarefa com data, hora, duração e etiquetas e conferir no app Google Tasks.
  - [ ] Concluir/reabrir tarefa no Google Tasks e confirmar atualização no Ratio (foco/60s).
  - [ ] Criar subtarefa e confirmar vínculo `parent`.
  - [ ] Criar/editar tarefa offline e verificar `pendingSync`.
  - [ ] Testar conta antiga com tarefas locais sem `googleTaskId` e confirmar deduplicação na migração.

---

## 8. Checkpoint R1 — Refinamento do Design System (Concluído)

### Regras de design (obrigatórias nos próximos checkpoints)
Consulte [docs/design-rules.md](file:///g:/Dev/impluvium/docs/design-rules.md) antes de migrar qualquer módulo futuro.

### Contagens antes / depois (34 arquivos no escopo)
| Métrica | Antes | Depois | Variação |
|---|---:|---:|---:|
| `rounded-3xl` | 12 | **0** | -100% |
| `rounded-2xl` | 46 | **2** *(apenas Modal/Drawer)* | -95.7% |
| `rounded-xl` | 91 | **89** | -2.2% |
| `rounded-lg` | 11 | **70** | +536% |
| `rounded-full` | 47 | **41** *(avatares, switch, bolinhas, pills ≤ 24px, FAB)* | -12.8% |
| `border` | 74 | **28** *(controles/inputs/divisores)* | **-62.2%** |
| `border-border` | 63 | **4** | **-93.7%** |
| `border-field-border` | 0 | **11** *(inputs/selects)* | +11 |
| `border-accent` | 20 | **11** | -45% |
| `border-dashed` | 5 | **0** | -100% |
| `bg-linear-*` | 4 | **0** | -100% |

### Decisões de tokens (`src/styles/index.css`)
- `--radius: 0.5rem` (8px), `--field-radius: 0.5rem` (8px).
- Claro: `--background: #f6f3ed`, `--surface: #ffffff`, `--surface-secondary: #f1ede5`, `--border: #e8e2d7`, `--separator: #eeeae1`, `--field-border: #d9d1c2`, `--surface-shadow: 0 1px 2px rgba(35,31,26,0.04)`, `--field-shadow: none`.
- Escuro: `--background: #14110e`, `--surface: #1f1b16`, `--surface-secondary: #28231d`, `--border: #2f2922`, `--separator: #2a241d`, `--field-border: #3f372e`, `--surface-shadow: 0 1px 2px rgba(0,0,0,0.28)`, `--field-shadow: none`.
- Shell: Sidebar `240px` / `64px`, TopBar `56px`, container fluido `max-w-[1680px]`.
- Hub: 1 col mobile → 2 cols `md` → 8/4 `lg` → 5/4/3 `xl`; `ModulePulse` com `auto-fit minmax(180px, 1fr)`; `NowCard` chapado `bg-accent/10`.
- Dialogs: `sm` 420px, `md` 560px, `lg` 720px, `xl` 880px, Drawer lateral 520px.

---

## 9. Checkpoint 06 Revisado — Tarefas no Drive (`tasks.json`) + Espelho `RA - Ratio` (Concluído)

### Auditoria (Passo 0)
- **Escopos OAuth:** `https://www.googleapis.com/auth/calendar` já está presente em `src/lib/supabase.ts` e `src/lib/googleCalendar.ts` (cobre `calendars.insert`, `calendarList.list`, `calendarList.patch` e `events` CRUD/`syncToken`). O escopo `tasks` foi mantido temporariamente para permitir a migração única de leitura de usuários antigos (pendência: remover na limpeza final).
- **Duração padrão e recorrência:** tarefas com hora sem `durationMinutes` usam `60` minutos. Recorrências simples (`todo dia`/`diária`, `toda semana`/`semanal`, `todo mês`/`mensal`) são mapeadas para `RRULE`; expressões complexas espelham apenas a próxima ocorrência.
- **Pontos filtrados contra duplicidade:** `calendarBlocking.ts`, `alarms.ts` (`upsertCalendarEventAlarm`), `DaySchedule.tsx`, `HubDashboard.tsx` (`nextTimedEvent`), `CalendarModule.tsx` e `ClockModule.tsx` (já ignorava).

### Arquitetura e Contrato Atualizado
- **ID canônico:** `task.id` (`googleTaskId` e `pendingSync` removidos de `PriorityTask` / `SubtaskItem`).
- **Armazenamento no Drive (`appDataFolder`):**
  - `tasks.json` via `useDriveDomain` (envelope v1, merge por `updatedAt` com tombstones de 30 dias em `taskTombstones`).
  - `tasks-premigration-backup.json`: gravado ANTES da importação única do Google Tasks.
  - `tasks-archive-YYYY.json`: concluídas com > 90 dias (arquivamento automático no máximo 1x por semana, rastreado via `manifest.lastTasksArchiveAt`).
- **Migração legada somente-leitura:** `src/lib/googleTasks.ts` foi removido e substituído por `src/lib/legacyGoogleTasksImport.ts` (sem nenhuma operação de escrita na Tasks API).
- **Espelho `"RA - Ratio"` (`src/lib/ratioCalendarMirror.ts`):**
  - Criação/reuso sem duplicata (reconcilia por menor ID se houver duplicata sem apagar o outro automaticamente) e cor `#e4ad1c` / `#1a1506` via `calendarList.patch?colorRgbFormat=true`.
  - Debounce de `3s`, hash estável (`calendarSyncedHash`) para evitar reenvios, `reminders.useDefault: false`, `extendedProperties.private = { impluviumRid: task.id, impluviumKind: 'ratio-task' }`.
  - Pull incremental com `syncToken` (foco + a cada 60s visível), ignorando eco pelo `updated` retornado. Falhas nunca bloqueiam o Ratio.
- **UI & Textos:** `SettingsDialog` (seção **"Calendário RA - Ratio"** com Ressincronizar, Switch de espelhamento e Remover calendário), `LoginScreen`, `LegalPages`, `registry.ts` e `PriorityModule` atualizados. Exportação JSON agora inclui `tasks` (credenciais continuam mascaradas).

### Checklist manual pendente
- [ ] Conferir gravação de `tasks-premigration-backup.json` no appDataFolder na primeira carga após atualização.
- [ ] Criar tarefa com data+hora e verificar criação no calendário `RA - Ratio` (cor `#e4ad1c`).
- [ ] Mover/editar título do evento no Google Calendar e confirmar reflexo no Ratio (foco/60s).
- [ ] Concluir tarefa e confirmar prefixo `"✓ "` + cor grafite; reabrir e confirmar retorno.
- [ ] Desligar o Switch de espelhamento e confirmar que nenhuma escrita é feita no Calendar.
- [ ] Apagar o calendário `RA - Ratio` no Google Calendar e confirmar recriação automática ao sincronizar.
- [ ] Confirmar que eventos `RA - Ratio` não aparecem duplicados no Hub, Agenda, Calendário nem nos alarmes.

### Pendências registradas
- Remover o escopo `tasks` de `supabase.ts` e `googleCalendar.ts` na limpeza final (após migração dos usuários).
- Confirmar na `CalendarModule` o selo visual `"gerenciado pelo Ratio"` na lista lateral de calendários caso ele esteja visível.
- Aviso opcional de reconstrução de tarefas a partir de eventos `RA - Ratio` caso `tasks.json` esteja corrompido.
- `SettingsDialog`: `"Remover calendário"` pode ser envolvido em `ConfirmDialog` dedicado (hoje aciona `handleRemoveRatioCalendar`).

---

## 10. Correções Pontuais do Hub (Concluído)
1. **Grid sem buracos (`HubDashboard.tsx`):** `< md` 1 col → `md` 2 cols (`NowCard` e `Agenda` span-2, `PriorityList` e `QuickNotes` lado a lado) → `lg` 12 cols (`Agenda` 7 cols altura cheia | coluna direita 5 cols) → `xl+` 12 cols (`Agenda` 5 cols altura cheia | coluna direita 7 cols com `NowCard` largura dupla no topo + `PriorityList` e `AllDayList`/`QuickNotes` lado a lado abaixo).
2. **Agenda (`DaySchedule.tsx`):** rolagem automática via `scrolledDayKeyRef` — hoje: `nowMinutes - 60`; outro dia: `blocks[0].startMinutes - 30` ou `07:00`. Linha vermelha de "agora" mantida. Container `flex-1 min-h-[380px] max-h-[560px]`.
3. **Alturas e `ScrollShadow`:** `PriorityList` e `QuickNotes` usam `h-full` + `ScrollShadow` do HeroUI com rolagem interna, sem esticar a página nem deixar espaço morto.
4. **Formatação pt-BR:** data do cabeçalho sem `capitalize` (ex.: `"sábado, 19 de dezembro"`); `formatTaskDatePtBr` exibe datas relativas (`hoje`, `amanhã`, `em 3 dias`) ou `"10 jan 2027"`, nunca ISO; etiquetas em `Chip` discreto (`rounded-full text-xs`).
5. **Notas Rápidas (`QuickNotes.tsx`):** `stripMarkdownPreview` remove separadores (`====`, `---`, `###`), marcações markdown e colapsa espaços em até 2 linhas (`line-clamp-2`).
6. **Tipografia mínima de 12px (`text-xs`):** removidos `text-[11px]` nos cards do Hub e nos horários do `DaySchedule`.
7. **Faixa `ModulePulse`:** em desktop (`lg+`, com sidebar visível) exibe apenas módulos com dado vivo em linha compacta; no mobile/tablet (`< lg`) mantém o grid completo.
8. **Sidebar / `registry.ts`:** item do Hub renomeado de `"Impluvium"` para `"Início"`.

---

## 11. Gravitus — Parte 1 (G1: Fundação de Dados) (Concluído)

### Decisão de arquitetura (Auditoria)
- **Estratégia escolhida:** **(a) índice leve + corpos fragmentados em 32 shards (`gravitus-index.json` + `gravitus-shard-00..31.json`)**.
  - Motivo: suportar ~2.000 notas sem travar o pull de 60s. O índice mantém apenas metadados + `snippet` limpo (~300–500 KB no pior caso); corpos ficam em shards determinísticos via hash FNV-1a (`getShardNameForNote`), atualizados apenas quando uma nota daquele shard muda.
- **Parser YAML:** implementação pura em `src/lib/gravitus/parser.ts` (sem nova dependência no bundle). Frontmatter inválido ou sem fechamento **nunca** perde o corpo e registra avisos em `warnings`.
- **Derivados NÃO persistidos:** `orbit`, `weight`, `type`, `role` e `bridges` não são fonte da verdade em `GravitusNote` / `GravitusNoteIndexItem` (serão calculados no G2). Na importação, são ignorados para recálculo.

### Arquivos criados
- [types.ts](file:///g:/Dev/impluvium/src/lib/gravitus/types.ts): `GravitusNote`, `GravitusNoteIndexItem`, `GravitusSystem`, `GravitusIndexData`, `GravitusShardData`, `ParsedNoteFile`, `WikiLinkRef`, `ResolvedWikiLink`, `GravitusExportSnapshot`.
- [params.ts](file:///g:/Dev/impluvium/src/lib/gravitus/params.ts): objeto único `DEFAULT_GRAVITUS_PARAMS` fiel ao `GEMINI.md` (pesos 3/2/1, meia-vida 30d, cross-system 1,5x, percentis 10%/30%, histerese 3pp/7d, archive 180d, Sol 20%/7d, binário 3/0,15, sobreposição 3, reclassificação, supernova, fusão, limites, EMA/throttle 1x/min, 32 shards, tombstones 30d).
- [parser.ts](file:///g:/Dev/impluvium/src/lib/gravitus/parser.ts): `parseNoteFile`, `serializeNoteFile`, `extractWikiLinks` (ignora código inline/fenced), `resolveWikiLinks` (por `id` → título normalizado sem acentos/case, desempate no mesmo sistema, fantasma), `extractBodyTags`, `mergeUniqueTags`, `extractCleanSnippet`.
- [store.ts](file:///g:/Dev/impluvium/src/lib/gravitus/store.ts): `getShardNameForNote`, `noteToIndexItem`, `createInboxSystem`, `createSeedVault` (`gravitus-core` + `Teoria Gravitus`), `mergeGravitusIndex`, `mergeGravitusShard`, `verifyIndexBodyConsistency`, `createAccessTracker`, `migrateQuickNotesToGravitus`.
- [gravitusFoundation.test.ts](file:///g:/Dev/impluvium/tests/gravitusFoundation.test.ts): 12 testes unitários.

### Persistência, Migração e Adaptador
- `src/lib/cloud/driveStore.ts`: adicionados `gravitus-index.json`, `notes-premigration-backup.json`, `gravitus-shard-*.json` e `manifest.notesMigratedToGravitus`.
- `src/App.tsx`: `gravitus-index.json` conectado via `useDriveDomain`. No primeiro login com `!manifest.notesMigratedToGravitus`, grava backup `notes-premigration-backup.json`, migra `QuickNote[]` de forma idempotente para `inbox` (sem adicionar semente se já havia notas) ou cria `gravitus-core` + `"Teoria Gravitus"` se o cofre estava vazio. `NotesModule` e `Hub` seguem funcionando via adaptador atual até o G3.

### Pendências para G2 / G3
- G2: cálculo puro de gravidade, órbitas, Sol, pontes, binários, sobreposição, reclassificação, supernova, fusão de fronteira e registro de reorganizações com Desfazer (relógio injetável).
- G3: escrita/leitura sob demanda dos corpos nos shards `gravitus-shard-XX.json` ao abrir/editar notas + nova UI do Gravitus + skeleton para `missingBodyIds` + renomear rótulo `"Notas Rápidas"` para `"Gravitus"`.

---

## 12. Gravitus — Parte 2 (G2: Motor Automático) (Concluído)

### Arquivos criados (`src/lib/gravitus/`)
- [engineTypes.ts](file:///g:/Dev/impluvium/src/lib/gravitus/engineTypes.ts): tipos de grafo (`GravitusGraph`), estado derivado (`DerivedNoteState`), afinidade (`SystemPairAffinity`), cache de histerese (`GravitusDerivedCache`), lease (`AutomationLease`), log de reorganizações (`GravitusReorgLogEntry`) e propostas (`GravitusAutomationProposal`).
- [engine.ts](file:///g:/Dev/impluvium/src/lib/gravitus/engine.ts): `buildGraph`, `neighborWeights`, `detectSubcommunities` (propagação de rótulos determinística), `deterministicSystemId` (FNV-1a dos IDs ordenados), `inferNewNoteSystem`, `evaluateGravitus` (relógio `now` injetável) e `undoReorganization`.
- [orchestrator.ts](file:///g:/Dev/impluvium/src/lib/gravitus/orchestrator.ts): `GravitusOrchestrator` (debounce leve `5s`, avaliação estrutural `24h` / abertura / importação, agendamento via `requestIdleCallback` se custo > `50ms`).
- [gravitusEngine.test.ts](file:///g:/Dev/impluvium/tests/gravitusEngine.test.ts): 8 testes com relógio simulado cobrindo sistemas pequenos, estabilidade do Sol, histerese de órbita, herança de contexto, reclassificação com confirmação dupla + notas travadas, modo `'notify'`, lease multi-dispositivo, IDs determinísticos, Desfazer (bloqueio 30d), supernova e benchmark de 2.000 notas.

### Fórmulas e decisões finais
- **Gravidade:** `G = backlinksNorm * 3 + accessNorm * 2 + recencyNorm * 1`, cada componente normalizado `[0..1]` por sistema; backlinks de outro sistema pesam `1.5x`; meia-vida da recência `30 dias`; `weight = Math.round(100 * G / Gmax)`.
- **Órbitas e sistemas pequenos:** para `< 10` notas não-Sol: `1ª → órbita 1`, `2ª–3ª → órbita 2`, restante → `órbita 3`. Para `≥ 10` notas não-Sol: `top 10% → 1`, `10–30% → 2`, restante → `3`. Histerese: margem `3 p.p.` ou `7 dias`. Órbita 3 com `> 180 dias` sem uso → `type: 'archive'`.
- **Afinidade simétrica:** `coreAffinity` conta links entre notas `orbit <= 1` (Sol–Sol pesa `2`); `coreAffinityN = coreAffinity / max(1, min(|core(a)|, |core(b)|))`; binário quando `coreAffinity >= 3` e `coreAffinityN >= 0.15`; zona de sobreposição quando `>= 3` notas de borda (`orbit >= 2`) conectadas entre dois sistemas.
- **Automação estrutural:** aquecimento `14 dias`, mínimo `30 notas`, taxa `1 mudança/sistema/semana`, lease `deviceId + 10 min`, IDs determinísticos (`auto-<hash>` / `bridge-<hash>`). Desfazer restaura sistemas, remove sistema `auto` vazio e bloqueia a proposta por `30 dias`.
- **Desempenho (bug O(N²) corrigido):** `buildGraph` foi refatorado para indexar `byNoteId` e `byNormTitle` uma única vez (`O(N)`). O tempo total da suíte `gravitusEngine.test.ts` (8 testes, incluindo avaliação completa de 2.000 notas) caiu de **1.288 ms para 60 ms** (meta `< 200 ms`).

---

## 13. Gravitus — Parte 3 (G3: Interface de Notas) (Concluído)

### Componentes criados (`src/modules/notes/`)
- [GravitusModule.tsx](file:///g:/Dev/impluvium/src/modules/notes/GravitusModule.tsx): substituiu `NotesModule.tsx` (removido). Layout 3 painéis em `lg+`, 2 painéis + Drawer em `md`, pilha com abas (`Notas | Editar | Pré-visualizar | Conexões`) no mobile. Lixeira de 30 dias com `Restaurar`, botão `"Adicionar guia Teoria Gravitus"` quando ausente, `createAccessTracker` ao abrir notas.
- [GravitusSidebar.tsx](file:///g:/Dev/impluvium/src/modules/notes/GravitusSidebar.tsx): árvore `Sistemas > órbitas > notas`, busca sem acentos, filtros por órbita e tag, Sol destacado em `accent`, cores de sistema via `--system-1..8` (claro e escuro em `src/styles/index.css`).
- [GravitusEditor.tsx](file:///g:/Dev/impluvium/src/modules/notes/GravitusEditor.tsx): título grande, textarea auto-altura, modos `Editar | Pré-visualizar | Dividido`, status `Salvo / Salvando / Erro`, `Ctrl/Cmd+S`, autocomplete `[[` mostrando sistema + `"Criar nota"`, prompt ao renomear título para atualizar `[[links]]` nas notas que apontam para ela.
- [GravitusPreview.tsx](file:///g:/Dev/impluvium/src/modules/notes/GravitusPreview.tsx): renderizador Markdown puro em **React JSX** (sem `dangerouslySetInnerHTML`, imune a XSS por construção), wikilinks clicáveis (fantasmas com estilo tracejado), `#tags` clicáveis para filtrar e `- [ ]` clicável.
- [GravitusConnectionsPanel.tsx](file:///g:/Dev/impluvium/src/modules/notes/GravitusConnectionsPanel.tsx): painel somente leitura `"Órbita e conexões"` (sistema, órbita, `weight`, `"Por que esta órbita?"`, backlinks, links de saída, fantasmas, conexões com outros sistemas, selos `"Binário com X"` / `"Sobreposição com Y"`). Único controle manual: `"Corrigir classificação"` (move + trava; e `"Destravar"`).
- [ReorgLogDrawer.tsx](file:///g:/Dev/impluvium/src/modules/notes/ReorgLogDrawer.tsx): Drawer com registro de reorganizações (data legível pt-BR, motivo, notas afetadas) e botão `Desfazer`.

### Outras atualizações
- [links.ts](file:///g:/Dev/impluvium/src/lib/gravitus/links.ts): `renameWikiLinksInBody`, `toggleMarkdownCheckboxAtLine` e `getSystemColorVar`.
- [registry.ts](file:///g:/Dev/impluvium/src/modules/registry.ts): `name: 'Gravitus'`, ícone `Orbit`, tagline `'Seu conhecimento em órbita'`.
- [CommandPalette.tsx](file:///g:/Dev/impluvium/src/components/shell/CommandPalette.tsx): ações `"Nova nota"` e `"Ir para nota…"` (até 8 resultados).
- [ModulePulse.tsx](file:///g:/Dev/impluvium/src/modules/hub/ModulePulse.tsx): suporte a `"N notas · M sistemas"`.
- [gravitusUiHelpers.test.ts](file:///g:/Dev/impluvium/tests/gravitusUiHelpers.test.ts): 4 testes novos (renomeação de links com alias/seção/código, checkbox, variáveis `--system-1..8`, sanitização de snippet).

### Pendências registradas para G3b / G4
- Adicionar seção `"Gravitus"` em `SettingsDialog.tsx` (`Reorganização automática: Automática | Só avisar | Desligada` + parâmetros somente leitura em `"Avançado"`).
- Mover a persistência dos corpos de nota de `notes.json` (adaptador) para leitura/escrita direta nos shards `gravitus-shard-XX.json` (com `missingBodyIds` skeleton).
- Remover regras `.notes-*` órfãs de `src/styles/app.css` na limpeza final (zero referências `.ts/.tsx` confirmadas por grep).
- G4: visualização solar concêntrica interativa usando `neighborWeights` e os tokens `--system-1..8`.

---

## 14. Gravitus — Parte 4 (G4: Visualização em Grafo Canvas 2D) (Concluído)

### Arquivos criados
- [graphLayout.ts](file:///g:/Dev/impluvium/src/lib/gravitus/graphLayout.ts): layout determinístico puro (zero libs de grafo):
  - Raios não lineares das órbitas: `0 : 1 : 2.2 : 4` (base `48px` → `0, 48, 106, 192px`).
  - Ângulo estável derivado de hash FNV-1a do `id`.
  - Orientação para sistemas vizinhos via média vetorial ponderada por `neighborWeights` (com leve jitter determinístico para evitar sobreposição exata).
  - Galáxia: simulação determinística de forças (60 iterações, semente fixa) com cache persistido (`impluvium-gravitus-galaxy-cache-v1`) e histerese por assinatura de sistemas/afinidade.
- [GravitusGraphView.tsx](file:///g:/Dev/impluvium/src/modules/notes/GravitusGraphView.tsx): renderizador **Canvas 2D próprio** (zoom semântico Galáxia → Sistema → Nota, viewport culling, nível de detalhe por zoom, hit-testing em coordenadas mundo):
  - Pan/zoom por mouse, toque (`pinch`) e teclado (`+`, `-`, setas, `0`).
  - Zonas de sobreposição translúcidas com tooltip (`"X nota(s) de A e B se tocam aqui"`), linhas espessas para binários, pontes em arco, fantasmas vazados.
  - Busca para centralizar nó, filtros (órbitas, arquivo, fantasmas), animação orbital opcional (**desligada por padrão** e sempre desativada em `prefers-reduced-motion`).
  - Alternância acessível **"Lista"** equivalente (navegável por teclado e leitor de tela).
  - Integrado como aba **`Grafo`** em [GravitusModule.tsx](file:///g:/Dev/impluvium/src/modules/notes/GravitusModule.tsx).
- [gravitusGraphLayout.test.ts](file:///g:/Dev/impluvium/tests/gravitusGraphLayout.test.ts): 3 testes novos (determinismo, histerese/cache de galáxia, orientação para sistema vizinho).

### Verificação
- Todos os cálculos de cor leem tokens CSS (`--system-1..8`, `--accent`, `--foreground`, `--muted`, `--background`, `--separator`) respeitando claro e escuro.
- Medições visuais interativas de 60fps com 2.000 nós ficam pendentes para teste manual no navegador (o motor `evaluateGravitus` já foi validado em `< 60ms` na suíte G2).


---

## 8. Melhorias de Jornada do Usuário, Mobile UX (M3 + HeroUI v3) e Gravitus

- **Gravitus (`src/modules/notes/GravitusGraphView.tsx`):** grafo animado por padrão (`animateOrbits = true`, respeitando `prefers-reduced-motion`), com botão **Pausar / Animar** sempre visível (inclusive no mobile) e controles de zoom/filtros com alvos de toque amigáveis e rolagem horizontal no mobile.
- **Configurações (`src/components/SettingsDialog.tsx`):** restaurado como modal sobreposto via `ResponsiveModal` (`size="xl"` centralizado no desktop, bottom-sheet full no mobile), com botões Cancelar e Salvar Preferências no rodapé e fechamento por backdrop/Esc (protegido quando há `ConfirmDialog` aberto).
- **Navegação Mobile & Jornada (`src/components/shell/MobileNav.tsx`, `TopBar.tsx`, `AppShell.tsx`):**
  - Barra inferior no padrão Material Design 3: 5 destinos distribuídos uniformemente (`Hub`, `Ratio`, `Agenda`, `Gravitus`, `Mais`) com pílula ativa ao redor do ícone (`bg-accent/20`) e alvos `>= 48px`.
  - Botão de criação rápida (`+`) movido para **FAB circular** flutuante acima da barra inferior (`size-14`, canto inferior direito, `safe-area-inset-bottom`).
  - `TopBar` com alvos de toque `>= 44px` no mobile (busca e indicador de sync) e `AppShell` com `pb-24` no mobile para não encobrir conteúdo.


---

## 15. Homologação Vercel, Agrupamento no Ratio e Isolamento Drive-only (2026-12-24)

### O que foi feito
- **Vercel (`impluvium` / `homolog`):** removida restrição `gitBranch: "homolog"` de `GOOGLE_TOKEN_ENCRYPTION_KEY` e habilitadas as variáveis de ambiente para `production`, `preview` e `development` compartilhando o projeto Supabase `Impluvium` (`ghbwwauazfdywgtdvfth`). Domínio `https://impluvium-homolog.vercel.app/` validado.
- **CSP ([vercel.json](file:///g:/Dev/impluvium/vercel.json)):** liberadas fontes `https://use.typekit.net` em `font-src` e `'unsafe-inline'` em `style-src-elem`.
- **Agrupamento no Ratio ([PriorityModule.tsx](file:///g:/Dev/impluvium/src/modules/priority/PriorityModule.tsx)):** adicionado seletor `#ratio-group-select` com opções `Sem grupo`, `Prioridade`, `Categoria` e `Departamento`, grupos recolhíveis, sem grupos vazios e estilização via classes Tailwind (sem `style={{}}` estático). Preferência `groupPrefs` sincronizada via `ratio.json` no Google Drive.
- **Isolamento de contas e persistência 100% Google Drive:**
  - Criado [memoryStore.ts](file:///g:/Dev/impluvium/src/lib/memoryStore.ts) (RAM volátil) e removidas todas as leituras/gravações de dados do usuário em `localStorage` (`usePriorityStore.ts`, `App.tsx`, `alarms.ts`, `moodData.ts`, `driveStore.ts`, `PriorityModule.tsx`, `CalendarModule.tsx`, `FocusModule.tsx`, `FinanceModule.tsx`, `GravitusModule.tsx`, `GravitusGraphView.tsx`, `QuickNoteModal.tsx`).
  - `clearUserLocalCaches({ preserveTheme: false })` executado no boot e no logout; `handleLogoff` e troca de conta em `onAuthStateChange` fazem `window.location.replace('/')` para zerar memória React e evitar vazamento entre contas.

### Decisões
- Mantido `sb-*` (gerenciado internamente pelo Supabase Auth) como única persistência de sessão de login no navegador; zero chaves `impluvium*` / `calc-prioridade*` / `hub-quick-notes*` em `localStorage`.
- `activeModule` e tema seguem apenas via `settings.json` no Google Drive (por decisão explícita do usuário de não gravar nada do Impluvium em memória local do navegador).

### Checklist de teste manual
- [ ] Logar em `https://impluvium-homolog.vercel.app/` com conta A, validar carga do Drive e conferir em DevTools → Local Storage que não há chaves `impluvium*`.
- [ ] Testar agrupamento no Ratio (`Sem grupo`, `Prioridade`, `Categoria`, `Departamento`) em tema claro e escuro, desktop e mobile.
- [ ] Sair da conta A e entrar na conta B confirmando isolamento total de dados.
- [ ] Conferir console sem os 14 erros antigos de CSP.

---

## 16. Remoção de "Horário Fixo" como nível de prioridade (2026-12-24)

### O que foi feito
- [FilterDialog.tsx](file:///g:/Dev/impluvium/src/components/FilterDialog.tsx): removido o botão/toggle **"Horário Fixo"** de *Faixas de Prioridade* e do `activeCount`; filtros salvos gravam `includeFixed: false`.
- [PriorityModule.tsx](file:///g:/Dev/impluvium/src/modules/priority/PriorityModule.tsx): removido `'Horário Fixo'` de `formatFilterPriorityFlag` e ajustado o rótulo do grupo sem score (`calc.score === null`) de `'Horário Fixo / Agendada'` para `'Agendada'`.

### Decisões e pendências
- Modelo de dados (`rdm_fixo`, `baseScore: null`, `includeFixed` no tipo `PriorityFilter`) mantido por compatibilidade com tarefas já salvas no Drive e com os testes existentes (`tests/priority.test.ts`).
- `CategoryDialog.tsx` ainda possui `<option value="fixed">Horário Fixo</option>` na base da escala de categoria (fora do escopo da lista de prioridades).
- Se o usuário ainda tiver um filtro legado chamado `"Horário Fixo"` salvo no Drive (`ratio.json`), ele não é apagado automaticamente (pode ser excluído manualmente na barra lateral).

### Checklist de teste manual
- [ ] Abrir **Novo Filtro de Prioridade** e confirmar que *Faixas de Prioridade* exibe apenas `P10` a `P01`.
- [ ] No agrupamento por **Prioridade**, confirmar que tarefas agendadas sem score aparecem em **Agendada** (sem texto "Horário Fixo").

---

## 17. Cor da bolinha de checklist por prioridade no Ratio (2026-12-24)

### O que foi feito
- [PriorityModule.tsx](file:///g:/Dev/impluvium/src/modules/priority/PriorityModule.tsx): adicionado `getTierColor(score)` com os mesmos valores `light-dark(...)` de `.tier-*` em `app.css` e aplicada a variável CSS `--tier-color` em `.todoist-check` nas três renderizações de tarefa (lista agrupada, agendadas e lista plana). Zero CSS novo adicionado.

### Decisões
- Reutilizado `--tier-color`, que `.todoist-check` já consumia em `app.css`, mantendo o estado concluído (`aria-pressed="true"`) em `var(--success)` e suporte automático a tema claro e escuro.

---

## 18. Renomeação de `rdm_fixo` para `agendado` com exibição do horário (2026-12-24)

### O que foi feito
- [priority.ts](file:///g:/Dev/impluvium/src/lib/priority.ts): `TaskCategory` e `CATEGORY_META` atualizados de `rdm_fixo` para `agendado` (`tierLabel: 'Agendado'`), com `normalizeTaskCategory()` para compatibilidade retroativa com tarefas legadas salvas no Drive.
- [PriorityModule.tsx](file:///g:/Dev/impluvium/src/modules/priority/PriorityModule.tsx): usa `normalizeTaskCategory`, exibe `Agendado HH:mm` (ou `Agendado DD/MM` / `Agendado`) na pílula quando `calc.score === null`.
- [QuickAddDialog.tsx](file:///g:/Dev/impluvium/src/components/QuickAddDialog.tsx): usa `'agendado'` e exibe `Agendado HH:mm` no chip ao vivo.
- [TaskDetailDialog.tsx](file:///g:/Dev/impluvium/src/components/TaskDetailDialog.tsx), [CategoryDialog.tsx](file:///g:/Dev/impluvium/src/components/CategoryDialog.tsx), [FocusModule.tsx](file:///g:/Dev/impluvium/src/modules/focus/FocusModule.tsx): atualizados de `rdm_fixo` / `Horário Fixo` para `agendado` / `Agendado` (com horário no FocusModule).
- [priority.test.ts](file:///g:/Dev/impluvium/tests/priority.test.ts): atualizado para o novo ID `'agendado'`.

---

## 19. Generalização de textos particulares na interface (2026-12-24)

### O que foi feito
- [registry.ts](file:///g:/Dev/impluvium/src/modules/registry.ts#L66): tagline do módulo Ratio atualizada de `OCR/INP/RDM` para `'Prioridade 1–10, categorias, filtros, etiquetas e espelho no calendário RA - Ratio.'`.
- [EventDialog.tsx](file:///g:/Dev/impluvium/src/components/EventDialog.tsx#L600): placeholder atualizado de `Ex: Daily, Alinhamento, Revisão RDM…` para `Ex: Reunião, Alinhamento, Revisão…`.
- [priority.ts](file:///g:/Dev/impluvium/src/lib/priority.ts): `tierLabel` atualizado de `'Média (T1)'` / `'Trabalho 2'` para `'Média'` / `'Baixa'`.

### Observação
- A nota **"Rascunho do dia"** mostrada no print (`Use este espaço estilo Notion para anotar observações de OCRs, IDs de chamados ou pautas de RDM.`) já foi removida do código (`usePriorityStore.ts`) no commit `7cd774b`; se ainda aparece na conta do usuário, é porque ficou salva anteriormente em `notes.json` no Google Drive (pode ser editada ou excluída manualmente no Gravitus).

---

## 20. Correção do loop de reset de `activeNav` no Ratio (2026-12-24)

### Causa raiz
- Em [PriorityModule.tsx](file:///g:/Dev/impluvium/src/modules/priority/PriorityModule.tsx), um `useEffect([prefs])` adicionado ao remover `localStorage` sobrescrevia `activeNav`, `showMatrix`, `sortPrefs` e `groupPrefs` sempre que `prefs` recebia nova referência (causado por `onPrefsChange` e por pulls de `ratio.json` no Google Drive).
- Em [App.tsx](file:///g:/Dev/impluvium/src/App.tsx#L1450), o merge de `ratio.json` priorizava `remote.priorityPrefs ?? local.priorityPrefs`, puxando o `activeNav` antigo de volta para `Caixa de Entrada`.

### Correção
- Removido o `useEffect([prefs])` de `PriorityModule.tsx` para que a navegação em tela nunca seja sobrescrita por sincronizações em segundo plano.
- Alterado o merge de `ratio.json` em `App.tsx` para `local.priorityPrefs ?? remote.priorityPrefs`.

---

## 21. Correção de subtarefas não salvas no Drive e lentidão no Ratio (2026-12-24)

### Causas raiz
1. **Lentidão no Ratio / tempestade de chamadas ao Drive:** os 15 hooks `useDriveDomain` chamavam `invalidateDriveIndexCache()` + `readDomainFile(..., true)` simultaneamente a cada login, `focus`, `visibilitychange` e intervalo de 60s, sem deduplicação in-flight em `ensureFileIndex()` ([driveStore.ts](file:///g:/Dev/impluvium/src/lib/cloud/driveStore.ts)) — disparando 15 `GET /drive/v3/files` idênticos em paralelo.
2. **Subtarefas parecendo salvas e sumindo:** `handleSaveTaskDetails` ([App.tsx](file:///g:/Dev/impluvium/src/App.tsx)) exibia `"Alterações salvas!"` imediatamente antes do debounce de 2s de `useDriveDomain` gravar no Google Drive.

### Correções aplicadas
- [driveStore.ts](file:///g:/Dev/impluvium/src/lib/cloud/driveStore.ts): adicionado TTL de `5s` (`FILE_INDEX_TTL_MS`) e deduplicação in-flight (`inFlightIndexPromises`) em `ensureFileIndex()`.
- [useDriveDomain.ts](file:///g:/Dev/impluvium/src/lib/cloud/useDriveDomain.ts): removido `invalidateDriveIndexCache()` dentro de `pullNow()`, reduzido debounce de `2000ms` para `800ms` e exposto `flushNow(override?)`.
- [App.tsx](file:///g:/Dev/impluvium/src/App.tsx): `handleSaveTaskDetails` agora chama `await tasksDrive.flushNow(...)` e só exibe `"Alterações salvas no Drive!"` quando a gravação conclui (ou exibe toast de erro se falhar).

---

## 22. Polimento de UI/UX, responsividade mobile e acessibilidade via `/chrome-devtools` (2026-12-24)

### O que foi feito
- [PriorityModule.tsx](file:///g:/Dev/impluvium/src/modules/priority/PriorityModule.tsx):
  - Corrigida sobreposição do ícone de busca sobre o placeholder `"Buscar..."` (`pl-8` + `id`/`name="ratio-search"`).
  - Toolbar de agrupamento/ordenação agora usa `flex-wrap` e `max-w-[190px]` no mobile para eliminar o corte na borda direita em `390px`.
  - Estado vazio reestruturado conforme [design-rules.md](file:///g:/Dev/impluvium/docs/design-rules.md) (superfície plana `rounded-xl bg-surface`, sem borda tracejada gigante, e esconde a dica de tecla `<kbd>Q</kbd>` no mobile).
  - Substituídos `style={{}}` estáticos restantes da barra superior e da toolbar por classes Tailwind.
- **Acessibilidade (labels, `id` e `name` em campos de formulário):**
  - [EventInspectorPanel.tsx](file:///g:/Dev/impluvium/src/components/EventInspectorPanel.tsx): `id`/`name`/`aria-label` na busca de eventos.
  - [CronosTimerView.tsx](file:///g:/Dev/impluvium/src/modules/cronos/CronosTimerView.tsx): `id`/`name`/`aria-label` no input de atividade.
  - [GravitusSidebar.tsx](file:///g:/Dev/impluvium/src/modules/notes/GravitusSidebar.tsx): `id`/`name` na busca de notas.
  - [CyclesModule.tsx](file:///g:/Dev/impluvium/src/modules/cycles/CyclesModule.tsx): `id`/`name` nos inputs de data importante e descrição.
- [TopBar.tsx](file:///g:/Dev/impluvium/src/components/shell/TopBar.tsx): trocado `<button>` nativo dentro de `<Tooltip>` por `<Button isIconOnly>` do HeroUI v3 (evita aviso `PressResponder`).

---

## 23. Engenharia de Software — Fase 1: Otimização de Recursos, Observabilidade e Pirâmide de Testes (2026-12-24)

### O que foi feito
- **Otimização de Recursos (Code-splitting + manualChunks):**
  - [App.tsx](file:///g:/Dev/impluvium/src/App.tsx): convertidos os 9 módulos não-Hub (`PriorityModule`, `CalendarModule`, `MailModule`, `FinanceModule`, `CronosModule`, `CyclesModule`, `ProjectsGoalsModule`, `GravitusModule`, `MoodModule`) para `React.lazy()` com `<Suspense>` e `<ErrorBoundary scope={...} resetKey={activeModule}>`.
  - [vite.config.ts](file:///g:/Dev/impluvium/vite.config.ts): adicionados `manualChunks` (`vendor-tiptap`, `vendor-supabase`, `vendor-icons`), sem circular chunks.
  - **Impacto medido no bundle inicial:** `index-*.js` caiu de **`2,311.70 kB` (`691.52 kB` gzip)** para **`1,062.15 kB` (`334.32 kB` gzip)** (`-54%`), com `vendor-tiptap` (`487.73 kB`) e todos os 9 módulos carregados sob demanda.
- **Observabilidade (SoC + Security by Design):**
  - [observability.ts](file:///g:/Dev/impluvium/src/lib/observability.ts): ring buffers em memória (200 métricas, 100 erros, zero `localStorage`), redação automática de chaves sensíveis (`token`, `secret`, `email`, `auth`, `key`), Web Vitals (`web_vital.ttfb`, `web_vital.lcp`, `web_vital.cls`) via `PerformanceObserver` e inspetor somente leitura `window.__IMPLUVIUM_OBS__`.
  - [ErrorBoundary.tsx](file:///g:/Dev/impluvium/src/components/ErrorBoundary.tsx) e [main.tsx](file:///g:/Dev/impluvium/src/main.tsx): ErrorBoundary reutilizável seguindo [design-rules.md](file:///g:/Dev/impluvium/docs/design-rules.md) (`rounded-xl`, sem `rounded-3xl`) conectado a `recordError`.
  - [driveStore.ts](file:///g:/Dev/impluvium/src/lib/cloud/driveStore.ts): instrumentação de latência/erro em `drive.index` e `drive.read`.
- **Pirâmide de Testes:**
  - Unit: [observability.test.ts](file:///g:/Dev/impluvium/tests/observability.test.ts) (4 novos testes — redação de segredos, p50/p95, limites de buffer, NaN/Infinity).
  - E2E smoke via `/chrome-devtools` em `http://localhost:5173/#` (`Ratio → Gravitus → Finanças → Início` + `window.__IMPLUVIUM_OBS__.snapshot()`).

### Próximas fases planejadas (aguardando autorização)
- **Fase 2 — Offline-First + Caching:** IndexedDB isolado por `userId` (limpo no logout) + fila de sincronização offline no motor Drive.
- **Fase 3 — Clean Architecture / SoC / SOLID / UDF:** quebrar `App.tsx` e `FinanceModule.tsx` em contextos/repositórios por domínio com fluxo unidirecional explícito.

### Atualização — Observabilidade na Vercel (2026-12-24)
- Habilitado **Vercel Web Analytics** no projeto `impluvium` (`prj_uK93FcNWtmhkIB5QNwMq1X9FeQwW`).
- Instalados `@vercel/analytics` e `@vercel/speed-insights` e montados `<Analytics debug={false} />` + `<SpeedInsights debug={false} />` em [main.tsx](file:///g:/Dev/impluvium/src/main.tsx).
- `recordError` em [observability.ts](file:///g:/Dev/impluvium/src/lib/observability.ts) envia eventos sanitizados `app_error` (`source`, `status`, `domain` — zero PII/tokens) para o Vercel Analytics em produção, consultáveis via MCP da Vercel (`count_events`, `aggregate_pageviews`, `get_runtime_errors`, `query_observability_metrics`).
- Adicionado [errorBoundary.test.ts](file:///g:/Dev/impluvium/tests/errorBoundary.test.ts) (2 testes — captura, registro em observabilidade e reset automático via `resetKey`).

---

## 24. Engenharia de Software — Fase 2: Offline-First + Caching com IndexedDB isolado por `userId` (2026-12-24)

### O que foi feito
- **[offlineCache.ts](file:///g:/Dev/impluvium/src/lib/cloud/offlineCache.ts)** (novo): repositório IndexedDB (`impluvium-offline-cache-v1`, object store `domains`, índice `by_user`) com:
  - Chave composta `${userId}::${domain}` + validação dupla `rec.userId === userId` (isolamento estrito entre contas).
  - Flag `dirty` para mutações offline pendentes de sync.
  - Interface `OfflineCacheAdapter` (DIP / SOLID) + `createMemoryOfflineCacheAdapter()` para testes determinísticos.
  - Instrumentação de latência/erro em `observability.ts` (`offline_cache.hit`, `offline_cache.write`).
- **[useDriveDomain.ts](file:///g:/Dev/impluvium/src/lib/cloud/useDriveDomain.ts):**
  - Hidratação instantânea do IndexedDB ao logar/montar (permite leitura e edição offline imediatas).
  - Pull remoto em segundo plano com merge e gravação do estado limpo (`dirty: false`) no IndexedDB; se havia edições offline (`dirty: true`), faz push automático do resultado mesclado para o Google Drive.
  - Em `pushState` offline ou erro de rede, grava no IndexedDB com `dirty: true` para sobreviver a recarregamentos.
- **[App.tsx](file:///g:/Dev/impluvium/src/App.tsx):** `clearAllOfflineCaches()` executado no logout (`handleLogoff`) e na troca de conta (`onAuthStateChange`), garantindo zero vazamento entre contas.
- **[offlineCache.test.ts](file:///g:/Dev/impluvium/tests/offlineCache.test.ts)** (novo): 4 testes cobrindo isolamento entre `user-henry` / `user-guilherme`, ciclo `dirty: true → false`, limpeza por usuário/logout e rejeição segura de `userId` vazio.

### Checklist de teste manual (em `homolog` / `prod` onde `/api/google-auth` existe)
- [ ] Logar na conta A, aguardar sync e confirmar em DevTools → Application → IndexedDB → `impluvium-offline-cache-v1` → `domains` que as chaves seguem `${accountId}::${domain}` com `dirty: false`.
- [ ] Simular modo Offline no DevTools, editar uma tarefa, recarregar a página (deve manter a edição com `dirty: true`), voltar para Online e confirmar sync automático (`dirty: false`).
- [ ] Sair da conta A e confirmar que `impluvium-offline-cache-v1` foi limpo antes de entrar na conta B.

---

## 25. Engenharia de Software — Fase 3: Clean Architecture, SoC, SOLID e UDF no domínio Ratio (2026-12-24)

### O que foi feito
- **[ratioReducer.ts](file:///g:/Dev/impluvium/src/domain/ratio/ratioReducer.ts)** (novo): camada de domínio pura (zero dependências de React, browser ou Drive) com `RatioAction` (UDF) e relógio injetável `now`.
  - Corrigidos dois bugs silenciosos no modelo anterior: `TASKS_CLEAR_COMPLETED` e `FILTER_DELETE` agora registram tombstones (`taskTombstones` e `deletedIds`), evitando que itens apagados voltem no próximo merge do Google Drive.
- **[useRatioHandlers.ts](file:///g:/Dev/impluvium/src/hooks/useRatioHandlers.ts)** (novo): controlador de aplicação (SRP + DIP) que recebe dependências injetadas, despacha ações para `ratioReducer`, dispara flush imediato no Drive ao salvar detalhes de tarefa e exibe feedback via `showToast`.
- **[App.tsx](file:///g:/Dev/impluvium/src/App.tsx):** removidas ~107 linhas de mutações imperativas do Ratio (`+35/-107`), delegando para `useRatioHandlers`.
- **[ratioReducer.test.ts](file:///g:/Dev/impluvium/tests/ratioReducer.test.ts)** (novo): 4 suítes cobrindo CRUD de tarefas, tombstones de exclusão/limpeza de concluídas, filtros, categorias e cascata de renomeação/exclusão de etiquetas.

---

## 26. Engenharia de Software — Fases 3b, 4 e 5: Domínios do Workspace, Sharding/Arquivamento no Drive e Limpeza do CSS Legado (2026-12-24)

### O que foi feito
- **Fase 3b (SoC / SRP):**
  - [useWorkspaceDomains.ts](file:///g:/Dev/impluvium/src/hooks/useWorkspaceDomains.ts) (novo): encapsula estado e sync Drive dos domínios `Cronos` (`time-entries.json`, `cronos-active.json`), `Anos & Ciclos` (`cycles.json`), `Projetos & Metas` (`projects-goals.json`) e `Finance Ledger` (`finance-ledger.json`).
  - [App.tsx](file:///g:/Dev/impluvium/src/App.tsx): removidos 5 estados + 5 hooks `useDriveDomain` + 4 blocos de imports (`-68` linhas líquidas).
- **Fase 4 (Sharding e Arquivamento anual no Drive):**
  - [sharding.ts](file:///g:/Dev/impluvium/src/domain/cloud/sharding.ts) (novo): funções puras e determinísticas `partitionNotesIntoShards` (`gravitus-shard-XX.json`), `archiveOldCronosEntries` (retenção 180 dias por ano) e `archiveOldFinanceLedger` (retenção 365 dias por ano mantendo metadados ativos).
  - [driveStore.ts](file:///g:/Dev/impluvium/src/lib/cloud/driveStore.ts): adicionados tipos `` `time-entries-archive-${string}.json` ``, `` `finance-ledger-archive-${string}.json` `` e `lastWorkspaceArchiveAt` em `DriveManifest`.
  - [cloudSharding.test.ts](file:///g:/Dev/impluvium/tests/cloudSharding.test.ts) (novo): 3 testes cobrindo sharding sem perda e arquivamento anual.
- **Fase 5 (Limpeza de CSS legado com prova — Regra 8):**
  - [app.css](file:///g:/Dev/impluvium/src/styles/app.css): removidos **184 blocos CSS mortos (`131` classes únicas com zero referências em `src/` e `index.html`)**, incluindo `.notes-*`, `.hub-module-*`, `.hub-stat-*`, `.composer-*`, `.create-choice-*`, `.dialog-*`, `.task-detail-comment-*`, `.task-detail-side-*`, `.mood-history-*`, `.cal-avatar*`, `.finance-account-*` etc.
  - Tamanho de `app.css` caiu de `134,8 KB` para `109,3 KB` (`-25,5 KB`), e `dist/assets/index-*.css` caiu de `633,46 kB` (`69,42 kB` gzip) para `611,86 kB` (`66,35 kB` gzip).

---

## 27. Servidor MCP Próprio do Impluvium (`/api/mcp`) (2026-12-24)

### O que foi feito
- **Supabase (`ghbwwauazfdywgtdvfth`):** aplicada migração `create_mcp_tokens` criando `public.mcp_tokens` (RLS por `user_id` + `is_current_user_beta_allowed()`) e RPC `SECURITY DEFINER` `public.resolve_mcp_token(p_token_hash text)` (valida hash SHA-256, atualiza `last_used_at` e retorna `encrypted_refresh_token` sem necessidade de `SUPABASE_SERVICE_ROLE_KEY`).
- **Backend Vercel (`api/`):**
  - [_mcpDrive.ts](file:///g:/Dev/impluvium/api/_mcpDrive.ts): cliente Google Drive `appDataFolder` + adaptador em memória `createMemoryMcpDriveClient` (DIP).
  - [_mcpTools.ts](file:///g:/Dev/impluvium/api/_mcpTools.ts): 13 tools MCP (7 leitura: `list_tasks`, `list_notes`, `read_note`, `get_projects_and_goals`, `get_cycle_summary`, `get_cronos_summary`, `get_finance_summary`; 6 escrita com enforcement de escopo `read_write`: `create_task`, `update_task`, `complete_task`, `toggle_subtask`, `create_note`, `append_to_note`).
  - [mcp.ts](file:///g:/Dev/impluvium/api/mcp.ts): handler Streamable HTTP stateless (`@modelcontextprotocol/sdk`), autenticado via `Authorization: Bearer imp_mcp_...` + `decryptSecret` ([api/_crypto.ts](file:///g:/Dev/impluvium/api/_crypto.ts)).
- **Frontend:**
  - [mcpTokens.ts](file:///g:/Dev/impluvium/src/lib/mcpTokens.ts): geração local via Web Crypto + persistência apenas do hash SHA-256 no Supabase.
  - [McpAccessSection.tsx](file:///g:/Dev/impluvium/src/components/McpAccessSection.tsx) integrado em [SettingsDialog.tsx](file:///g:/Dev/impluvium/src/components/SettingsDialog.tsx) (aba **Sincronização**): gera token exibido uma única vez, copia snippet JSON pronto para o cliente MCP e revoga tokens ativos.
- **Testes:** [mcpTools.test.ts](file:///g:/Dev/impluvium/tests/mcpTools.test.ts) cobrindo todas as 13 tools e bloqueio de escrita em escopo `read`.

---

## 28. MCP OAuth 2.1 + PKCE S256 para Gemini Web Connected Apps (2026-12-24)

### O que foi feito
- **Supabase (`ghbwwauazfdywgtdvfth`):**
  - Aplicada migração `create_mcp_oauth_codes`: tabela `public.mcp_oauth_codes` (RLS `insert` apenas para `authenticated` no próprio `user_id` com `is_current_user_beta_allowed()`, zero acesso direto para `anon`) + RPC atômica `SECURITY DEFINER` `public.consume_mcp_oauth_code(...)` que valida uso único (`used_at is null`), TTL de 5 minutos, `client_id`, `redirect_uri` e `code_challenge` (PKCE S256) e grava o hash SHA-256 do token gerado em `public.mcp_tokens`.
- **Backend Vercel (`api/` + `vercel.json`):**
  - [_oauthHelpers.ts](file:///g:/Dev/impluvium/api/_oauthHelpers.ts): helpers puros (validação estrita de `redirect_uri` contra Open Redirect, `computePkceS256Challenge`, `isValidCodeVerifier`, builders RFC 9728 / RFC 8414).
  - [oauth.ts](file:///g:/Dev/impluvium/api/oauth.ts): endpoints `protected-resource` (RFC 9728), `authorization-server` (RFC 8414), `register` (RFC 7591 Dynamic Client Registration) e `token` (RFC 6749 + PKCE S256).
  - [mcp.ts](file:///g:/Dev/impluvium/api/mcp.ts): adicionado cabeçalho `WWW-Authenticate: Bearer resource_metadata="..."` em respostas `401`.
  - [vercel.json](file:///g:/Dev/impluvium/vercel.json): rewrites para `/.well-known/oauth-protected-resource`, `/.well-known/oauth-protected-resource/(.*)` e `/.well-known/oauth-authorization-server`.
- **Frontend:**
  - [oauthClient.ts](file:///g:/Dev/impluvium/src/lib/oauthClient.ts): validação cliente de parâmetros OAuth 2.1 + PKCE S256 e emissão de `authorization_code` com hash SHA-256 via Web Crypto.
  - [OAuthConsentPage.tsx](file:///g:/Dev/impluvium/src/components/OAuthConsentPage.tsx) e roteamento `/oauth/authorize` em [App.tsx](file:///g:/Dev/impluvium/src/App.tsx): bloqueio fail-fast de requisições inválidas/Open Redirect antes mesmo do login, preservação de query params em `sessionStorage` durante o login Google, seleção de escopo (`read_write` / `read`) e consentimento explícito.
- **Testes:** [oauthHelpers.test.ts](file:///g:/Dev/impluvium/tests/oauthHelpers.test.ts) (27 testes — whitelist/blacklist de `redirect_uri`, vetor oficial RFC 7636 Appendix B, validação de `code_verifier`, metadados RFC 9728/8414 e guarda do consentimento).

### Checklist de teste manual (após deploy em produção)
- [ ] Conferir `GET https://impluvium.vercel.app/.well-known/oauth-protected-resource` e `GET https://impluvium.vercel.app/.well-known/oauth-authorization-server`.
- [ ] No Gemini Web → Configurações → Apps Conectados → "Connect to an MCP server", informar `https://impluvium.vercel.app/api/mcp` (Client ID/Secret em branco), aprovar na tela de consentimento do Impluvium e testar listagem de tarefas.

---

## 29. Reestruturação do Módulo de Finanças ("Norte Financeiro") + Compras do Dia no Open Finance (2026-12-25)

### Causas raiz verificadas ao vivo (`/chrome-devtools` em produção)
1. **Compras do dia/recentes nos cartões ocultas:** `api/finance.ts` só buscava `/bills` para contas `CREDIT` no `overview` e em `bill-transactions` descartava transações sem `creditCardMetadata.billId` (ou `PENDING`) sempre que a fatura aberta já tinha lançamentos anteriores. No Nu Pagamentos (`balance = R$ 7.003,45`), C6 e Mercado Pago (`/bills = []`), todas as compras após o último fechamento ficavam invisíveis.
2. **Sem atualização manual na Pluggy:** ausência de botão para disparar `PATCH /items/{id}` e invalidar caches (`OVERVIEW_CACHE_TTL_MS` + `billTransactions`).
3. **Datas deslocadas e seletor de ano quebrado:** `new Date("YYYY-MM-DD")` recuava 1 dia em GMT-3; na virada de ciclo (`22/12`), o `<select>` de ano em `FinanceLedgerView` só oferecia `2027/2028` e zerava todos os gráficos de `2026`.
4. **Classificação errada e hardcode pessoal:** `suggestFromPluggyTransaction` jogava tudo sem match para `costCenters[0]` (`Alimentação`, colocando 13/13 despesas lá); `FinanceModule.tsx` continha hardcode pessoal (`getFixedAccountLabel`) e `2.543` linhas com CSS legado.

### O que foi feito
- **Backend & Pluggy ([api/finance.ts](file:///g:/Dev/impluvium/api/finance.ts), [pluggy.ts](file:///g:/Dev/impluvium/src/lib/pluggy.ts)):**
  - `overview` agora retorna também `creditTransactions` (com folga de +1 dia no `dateFrom` contra fronteira UTC/BRT).
  - `bill-transactions` suporta a fatura virtual `__UNBILLED__` (compras sem `billId` + `PENDING`) e sempre mescla compras sem `billId`/`PENDING` em faturas `OPEN`.
  - Nova ação autenticada `refresh-items` (verifica ownership via `loadUserOwnedItemIds`, chama `PATCH /items/{id}` e trata `409 RATE_LIMITED` graciosamente).
- **Domínio puro ([financeAnalytics.ts](file:///g:/Dev/impluvium/src/domain/finance/financeAnalytics.ts), [financeLedger.ts](file:///g:/Dev/impluvium/src/lib/financeLedger.ts)):**
  - Datas livres de drift UTC (`extractLocalIsoDate`, `formatDateBRSafe`), tradução de categorias Pluggy para pt-BR (`translatePluggyCategory`), `buildCardBillsModel` (fatura virtual `Fatura atual` + correção de faturas vencidas), `buildUnifiedMovements` (Conta + Cartão com `Hoje`/`Pendente`/`Fatura aberta`), `evaluateMonthlyCusteios` (checklist estilo Notion: `Pago` / `Detectado no banco` / `Falta pagar`), `inferExpenseClassification` (fallback em `Pessoal & Variados`, zero hardcode pessoal) e seletor de ano inteligente (`getAvailablePlanningYears`, `pickDefaultPlanningYear`).
- **UI simplificada em 4 visões (HeroUI v3 + Tailwind, [design-rules.md](file:///g:/Dev/impluvium/docs/design-rules.md)):**
  - [FinanceModule.tsx](file:///g:/Dev/impluvium/src/modules/finance/FinanceModule.tsx): orquestrador enxuto com botão **Atualizar bancos** e 4 abas (`Visão Geral`, `Movimentações`, `Planejamento`, `Investimentos`).
  - [FinanceOverviewView.tsx](file:///g:/Dev/impluvium/src/modules/finance/FinanceOverviewView.tsx): 4 KPIs limpos, card **Norte do Mês**, **Compras de Hoje e Recentes** (Conta + Cartão) e **Checklist de Custeios do Mês**.
  - [FinanceMovementsView.tsx](file:///g:/Dev/impluvium/src/modules/finance/FinanceMovementsView.tsx): **Cartões e Faturas** (abrindo direto na `Fatura atual` apenas com compras `<= hoje`, separando `Parcelas futuras` de 2027+ em card próprio + categorias em pt-BR) e **Extrato Bancário**.
  - [FinanceLedgerView.tsx](file:///g:/Dev/impluvium/src/modules/finance/FinanceLedgerView.tsx): seletor de ano com `2026` incluído, **Categoria única personalizável** (eliminando a duplicidade Categoria × Centro de Custo, mantendo `expenseType` derivado por retrocompatibilidade), `Custeios` renomeado para **Fixos & Orçamentos**, edição inline de **Categoria** e **Situação** em Despesas, rótulos visíveis acima dos campos e importação unificada (Conta + Cartão).
  - [FinanceInvestmentsView.tsx](file:///g:/Dev/impluvium/src/modules/finance/FinanceInvestmentsView.tsx): carteira agrupada com opção para ocultar ativos/cofrinhos zerados.
- **Testes:** [financeAnalytics.test.ts](file:///g:/Dev/impluvium/tests/financeAnalytics.test.ts) (8 testes).

### Pendências / Fora do escopo
- Remover classes `.finance-*` órfãs de [app.css](file:///g:/Dev/impluvium/src/styles/app.css) após confirmar zero referências restantes.
- Opcional: importador assistido de histórico CSV do Notion (`Finances-notion.zip`) para popular anos anteriores no Drive.
