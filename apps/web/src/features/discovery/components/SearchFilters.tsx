import {
  CHARGER_TYPES,
  CONNECTOR_TYPES,
  CONNECTORS,
  type ChargerSearchQuery,
  MATCH_PRESET_LABELS,
  MATCH_PRESETS,
} from '@ev-share/shared';
import { useId } from 'react';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';

export type FilterKey = 'radiusKm' | 'connector' | 'chargerType' | 'minPowerKw' | 'sort' | 'preset';

const FILTERS: {
  key: FilterKey;
  label: string;
  options: { value: string; label: string }[];
}[] = [
  {
    key: 'radiusKm',
    label: 'Within',
    options: [2, 5, 10, 25, 50].map((km) => ({ value: String(km), label: `${km} km` })),
  },
  {
    key: 'connector',
    label: 'Connector',
    options: [
      { value: '', label: 'Any' },
      ...CONNECTOR_TYPES.map((type) => ({ value: type, label: CONNECTORS[type].label })),
    ],
  },
  {
    key: 'chargerType',
    label: 'Type',
    options: [
      { value: '', label: 'AC or DC' },
      ...CHARGER_TYPES.map((type) => ({ value: type, label: type })),
    ],
  },
  {
    key: 'minPowerKw',
    label: 'Power',
    options: [
      { value: '', label: 'Any' },
      ...[7, 11, 22, 50].map((kw) => ({ value: String(kw), label: `${kw} kW or more` })),
    ],
  },
  {
    key: 'sort',
    label: 'Sort by',
    options: [
      { value: 'best', label: 'Best match' },
      { value: 'distance', label: 'Nearest' },
      { value: 'price', label: 'Lowest price' },
    ],
  },
  {
    key: 'preset',
    label: 'Best match favours',
    options: MATCH_PRESETS.map((preset) => ({ value: preset, label: MATCH_PRESET_LABELS[preset] })),
  },
];

interface SearchFiltersProps {
  query: ChargerSearchQuery;
  onChange: (key: FilterKey, value: string) => void;
}

export function SearchFilters({ query, onChange }: SearchFiltersProps) {
  const id = useId();
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {FILTERS.filter((filter) => filter.key !== 'preset' || query.sort === 'best').map(
        (filter) => (
          <div key={filter.key} className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-${filter.key}`} className="text-xs text-muted-foreground">
              {filter.label}
            </Label>
            <NativeSelect
              id={`${id}-${filter.key}`}
              wrapperClassName="w-full"
              value={String(query[filter.key] ?? '')}
              onChange={(event) => onChange(filter.key, event.target.value)}
            >
              {filter.options.map((option) => (
                <NativeSelectOption key={option.value} value={option.value}>
                  {option.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        ),
      )}
    </div>
  );
}
