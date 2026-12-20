# Regras de Design — Impluvium (Tailwind v4 + HeroUI v3)

> Contrato obrigatório para todos os módulos e checkpoints futuros.

## 1. Escala de Raios
- **Controles** (`Button`, `Input`, `Select`, `Tabs`, `Dropdown` item, `Chip` retangular): **8px (`rounded-lg`)** — `--radius: 0.5rem`, `--field-radius: 0.5rem`.
- **Cards, painéis, popovers, tiles**: **12px (`rounded-xl`)** — máximo permitido para superfícies da página.
- **Modal e Drawer / bottom-sheet**: **16px (`rounded-2xl` / `rounded-t-2xl`)** — único uso permitido.
- **`rounded-full`** somente para: `Avatar`, indicadores/bolinhas, `Switch`, `Chip` de status pequeno (≤ 24px de altura), e FAB circular mobile.
- **PROIBIDO `rounded-3xl`** em qualquer arquivo.

## 2. Política de Bordas (hierarquia por tom)
Ordem de preferência: **(1)** contraste de tom (`bg-background` vs `bg-surface` vs `bg-surface-secondary`); **(2)** sombra mínima em elementos flutuantes; **(3)** divisor (`divide-y divide-separator` ou `Separator`); **(4)** borda.
- **Cards sobre o canvas:** SEM borda (`bg-surface`).
- **Nunca borda dentro de borda:** itens internos usam `bg-surface-secondary` ou divisores.
- **Sidebar e TopBar:** apenas UMA linha divisória de 1px (`border-r border-separator` / `border-b border-separator`).
- **Mantêm borda:** `Input`/`Select`/`TextArea` (`border-field-border`), `Button` secondary/outline, `Checkbox`/`Radio`, foco/ativo (`ring-accent` ou `border-accent`), tabelas (cabeçalho e linhas).
- `Modal`/`Drawer`/`Popover`: apenas sombra + backdrop (sem borda).

## 3. Espaçamento e Densidade
- Gap entre cards: `gap-3` (mobile) / `gap-4` (`md+`).
- Padding de card: `p-4` (mobile) / `p-5` (`md+`). Nunca `p-6`/`p-8` em cards de dashboard.
- Cabeçalho de card: `text-sm font-semibold` com ação à direita.
- Itens de lista e tiles: mínimo `44px` no mobile (`min-h-[44px]`), `38px` no desktop (`sm:min-h-[38px]`), ícone `16–18px`.
- Estados vazios: enxutos (texto curto + CTA), sem borda tracejada gigante.

## 4. Layout e Grids por Breakpoint
- Container padrão: `mx-auto w-full max-w-[1680px] px-4 sm:px-5 lg:px-6 xl:px-8`.
- Sidebar expandida `240px` (compacta `64px`). TopBar `56px` (`h-14`).
- Hub: `< md` 1 col → `md` 2 cols → `lg` 8/4 (`lg:grid-cols-12`) → `xl` 5/4/3.
- Grades de tiles: `grid-cols-[repeat(auto-fit,minmax(180px,1fr))]`.
- Dialogs: `sm` 420px, `md` 560px, `lg` 720px, `xl` 880px, Drawer lateral 520px.

## 5. Um Elemento Accent por Tela
- Apenas **1** superfície preenchida com tinta da marca por tela (ex.: `NowCard` no Hub com `bg-accent/10` chapado).
- Sem gradientes decorativos (`bg-linear-*`), halos ou sombras coloridas.
- Item ativo da sidebar: `bg-surface-secondary` + barra de `2px` (`w-0.5 bg-accent`) à esquerda.

## 6. Exemplos (Certo vs Errado)

```tsx
// ✅ Certo: card plano, raio 12px, lista com divisor
<Card className="rounded-xl bg-surface p-4 md:p-5">
  <ul className="divide-y divide-separator">...</ul>
</Card>

// ❌ Errado: borda no card + borda no item + raio exagerado
<Card className="rounded-3xl border border-border bg-surface p-6">
  <li className="rounded-2xl border border-separator p-3">...</li>
</Card>
```
