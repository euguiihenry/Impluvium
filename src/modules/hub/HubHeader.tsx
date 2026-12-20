import { Chip } from '@heroui/react';
import {
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  Sun,
} from 'lucide-react';
import type { AutoWeatherSnapshot } from '../../lib/moodData';

interface HubHeaderProps {
  greeting: string;
  displayName: string;
  fullDateLabel: string;
  weather: AutoWeatherSnapshot | null;
}

function WeatherIcon({ label }: { label: string }) {
  if (label === 'Tempestade') return <CloudLightning size={14} />;
  if (label.includes('Chuva') || label === 'Garoa') return <CloudRain size={14} />;
  if (label === 'Nublado' || label === 'Neblina') return <Cloud size={14} />;
  if (label === 'Parcialmente nublado') return <CloudSun size={14} />;
  return <Sun size={14} />;
}

export function HubHeader({
  greeting,
  displayName,
  fullDateLabel,
  weather,
}: HubHeaderProps) {
  return (
    <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-0.5">
        <p className="text-xs font-medium text-muted">
          {fullDateLabel}
        </p>
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          <span>{greeting}, </span>
          <span className="text-accent">{displayName}</span>
        </h2>
      </div>

      {weather && (
        <Chip
          variant="soft"
          className="self-start sm:self-auto h-6 gap-1.5 rounded-full bg-surface px-2.5 text-xs font-medium text-foreground"
        >
          <WeatherIcon label={weather.conditionLabel} />
          <span className="tabular-nums font-semibold">{weather.temperatureC}°C</span>
          {weather.city && <span className="text-muted">• {weather.city}</span>}
        </Chip>
      )}
    </header>
  );
}
