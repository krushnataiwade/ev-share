import type { ChargerStatus } from '@ev-share/shared';
import { Badge } from '@/components/ui/badge';
import { STATUS_LABELS } from '../format';

const VARIANT: Record<ChargerStatus, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  DRAFT: 'outline',
  ACTIVE: 'default',
  INACTIVE: 'secondary',
  SUSPENDED: 'destructive',
};

export function ChargerStatusBadge({ status }: { status: ChargerStatus }) {
  return <Badge variant={VARIANT[status]}>{STATUS_LABELS[status]}</Badge>;
}
