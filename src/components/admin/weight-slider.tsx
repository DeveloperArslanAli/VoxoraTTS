'use client';

interface WeightSliderProps {
  value: number;
  normalizedValue: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}

function clampWeight(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function WeightSlider({
  value,
  normalizedValue,
  disabled = false,
  onChange,
}: WeightSliderProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-body-sm font-medium">Routing Weight</p>
        <span className="text-caption text-foreground-muted">Normalized: {normalizedValue}%</span>
      </div>

      <div className="grid grid-cols-[1fr_88px] items-center gap-3">
        <input
          type="range"
          min={0}
          max={100}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(clampWeight(Number(event.target.value)))}
          className="w-full"
        />

        <input
          type="number"
          min={0}
          max={100}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(clampWeight(Number(event.target.value)))}
          className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
        />
      </div>
    </div>
  );
}
