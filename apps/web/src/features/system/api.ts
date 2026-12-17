import type { HealthStatus } from '@ev-share/shared';
import { ApiError, apiRequest } from '@/lib/api';

function isHealthStatus(value: unknown): value is HealthStatus {
  return typeof value === 'object' && value !== null && 'db' in value && 'status' in value;
}

/**
 * Reads GET /health. A 503 from the API still carries a HealthStatus (database down),
 * so it is returned as data; only an unreachable API is an error.
 */
export async function fetchHealth(): Promise<HealthStatus> {
  try {
    return await apiRequest<HealthStatus>('/health');
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.code === 'SERVICE_UNAVAILABLE' &&
      isHealthStatus(error.details)
    ) {
      return error.details;
    }
    throw error;
  }
}
