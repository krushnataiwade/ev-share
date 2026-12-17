/** Enum values shared by the API (Prisma enums) and the web app. Keep in sync with schema.prisma. */

export const ROLES = ['USER', 'HOST', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const USER_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const CONNECTOR_TYPES = [
  'TYPE_2',
  'CCS2',
  'CHADEMO',
  'GB_T',
  'BHARAT_AC001',
  'BHARAT_DC001',
  'IEC_60309',
  'DOMESTIC_15A_SOCKET',
] as const;
export type ConnectorType = (typeof CONNECTOR_TYPES)[number];

export interface ConnectorInfo {
  label: string;
  current: 'AC' | 'DC' | 'AC/DC';
  /** Short, factual description shown in pickers and listings. */
  description: string;
}

/** Display metadata for connectors used in India (PROJECT_CONTEXT §6.1). */
export const CONNECTORS: Record<ConnectorType, ConnectorInfo> = {
  TYPE_2: { label: 'Type 2', current: 'AC', description: 'Most AC home and public chargers' },
  CCS2: { label: 'CCS2', current: 'DC', description: 'DC fast charging for most new cars' },
  CHADEMO: { label: 'CHAdeMO', current: 'DC', description: 'Older Japanese DC fast charging' },
  GB_T: {
    label: 'GB/T',
    current: 'AC/DC',
    description: 'Chinese standard (AC and DC variants), some imported vehicles',
  },
  BHARAT_AC001: {
    label: 'Bharat AC-001',
    current: 'AC',
    description: 'Indian low-power AC standard',
  },
  BHARAT_DC001: {
    label: 'Bharat DC-001',
    current: 'DC',
    description: 'Indian low-power DC standard',
  },
  IEC_60309: { label: 'IEC 60309', current: 'AC', description: 'Industrial socket (blue/red)' },
  DOMESTIC_15A_SOCKET: {
    label: '15 A 3-pin socket',
    current: 'AC',
    description: 'Household socket for portable 2W/3W/car chargers',
  },
};
