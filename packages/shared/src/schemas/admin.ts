import { z } from 'zod';
import type { ChargerStatus, Role, UserStatus } from '../constants/domain';
import { blank } from './common';
import type { ReportDto } from './trust';

/* ------------------------------------------------------------------ host earnings --- */

export interface EarningsMonthDto {
  /** YYYY-MM in India time. */
  month: string;
  /** "Dec 2026" */
  label: string;
  bookings: number;
  netPaise: number;
}

export interface EarningsChargerDto {
  id: string;
  title: string;
  status: ChargerStatus;
  completed: number;
  netPaise: number;
  rating: { average: number; count: number } | null;
}

/** `GET /hosts/me/earnings`. Amounts are simulated: no payment is taken (§13). */
export interface HostEarningsDto {
  completedBookings: number;
  upcomingBookings: number;
  pendingRequests: number;
  grossPaise: number;
  commissionPaise: number;
  netPaise: number;
  energyKwh: number;
  /** The last 6 months, oldest first, including empty months. */
  months: EarningsMonthDto[];
  chargers: EarningsChargerDto[];
}

/* -------------------------------------------------------------------------- admin --- */

const reason = z
  .string({ error: 'Give a reason' })
  .trim()
  .min(5, 'Give a reason of at least 5 characters')
  .max(500, 'Use at most 500 characters');

export const adminListQuerySchema = z.object({
  q: z.preprocess(blank, z.string().trim().max(100).optional()),
});
export type AdminListQuery = z.output<typeof adminListQuerySchema>;

export const adminUserStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
  reason,
});
export type AdminUserStatusInput = z.input<typeof adminUserStatusSchema>;

/** Suspend hides a charger and cancels its upcoming bookings; lifting it leaves it unpublished. */
export const adminChargerStatusSchema = z.object({
  status: z.enum(['SUSPENDED', 'INACTIVE']),
  reason,
});
export type AdminChargerStatusInput = z.input<typeof adminChargerStatusSchema>;

export const adminReportUpdateSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'RESOLVED', 'DISMISSED']),
  note: z.preprocess(blank, z.string().trim().max(1000).optional()),
});
export type AdminReportUpdateInput = z.input<typeof adminReportUpdateSchema>;

export const adminReviewStatusSchema = z.object({
  status: z.enum(['PUBLISHED', 'HIDDEN']),
  reason,
});
export type AdminReviewStatusInput = z.input<typeof adminReviewStatusSchema>;

export interface AdminStatsDto {
  users: number;
  suspendedUsers: number;
  hosts: number;
  activeChargers: number;
  suspendedChargers: number;
  bookings: { total: number; completed: number; upcoming: number; cancelled: number };
  openReports: number;
}

export interface AdminUserDto {
  id: string;
  name: string;
  email: string;
  roles: Role[];
  status: UserStatus;
  chargers: number;
  bookings: number;
  createdAt: string;
}

export interface AdminChargerDto {
  id: string;
  title: string;
  city: string;
  status: ChargerStatus;
  hostName: string;
  hostEmail: string;
  openReports: number;
  createdAt: string;
}

export interface AdminReportDto extends ReportDto {
  reporterName: string;
  chargerTitle: string | null;
  reviewText: string | null;
}

export interface AuditLogDto {
  id: string;
  adminName: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  createdAt: string;
}
