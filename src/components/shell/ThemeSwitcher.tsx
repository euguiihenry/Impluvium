import { Button, Dropdown, Label } from '@heroui/react';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '../SettingsDialog';

interface ThemeSwitcherProps {
  theme: ThemePreference;
  onChangeTheme: (next: ThemePreference) => void;
}

const THEME_LABELS: Record<ThemePreference, string> = {
  system: 'Automático (Sistema)',
  light: 'Claro',
  dark: 'Escuro',
};

export function ThemeSwitcher({ theme, onChangeTheme }: ThemeSwitcherProps) {
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  return (
    <Dropdown>
      <Button
        isIconOnly
        variant="ghost"
        size="sm"
        aria-label={`Alternar tema (atual: ${THEME_LABELS[theme]})`}
        className="rounded-lg text-muted hover:text-foreground"
      >
        <Icon size={18} />
      </Button>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu
          aria-label="Selecionar tema"
          selectedKeys={new Set([theme])}
          selectionMode="single"
          onAction={(key) => {
            if (key === 'system' || key === 'light' || key === 'dark') {
              onChangeTheme(key);
            }
          }}
        >
          <Dropdown.Item id="light" textValue="Claro">
            <Sun size={15} className="shrink-0 text-muted" />
            <Label>Claro</Label>
          </Dropdown.Item>
          <Dropdown.Item id="dark" textValue="Escuro">
            <Moon size={15} className="shrink-0 text-muted" />
            <Label>Escuro</Label>
          </Dropdown.Item>
          <Dropdown.Item id="system" textValue="Sistema">
            <Monitor size={15} className="shrink-0 text-muted" />
            <Label>Sistema</Label>
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
