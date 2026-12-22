import {
  type AvailabilityRule,
  approximateLocation,
  type ChargerDto,
  createChargerSchema,
  type LoadGuard,
  type Role,
  type updateChargerSchema,
} from '@ev-share/shared';
import type { z } from 'zod';
import { businessRule, forbidden, invalidTransition, notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { loadGuardColumns } from './loadGuard';
import { CHARGER_INCLUDE, type ChargerRow, toChargerDto, toChargerInput } from './charger.mapper';

/** Who is asking. Undefined for anonymous visitors. */
export interface Viewer {
  userId: string;
  roles: Role[];
}

const isAdmin = (viewer?: Viewer) => viewer?.roles.includes('ADMIN') ?? false;
const isOwner = (row: ChargerRow, viewer?: Viewer) => viewer?.userId === row.hostId;

export async function load(id: string): Promise<ChargerRow | null> {
  return prisma.charger.findUnique({ where: { id }, include: CHARGER_INCLUDE });
}

/**
 * Loads a charger the viewer may change. Unpublished chargers of other hosts answer 404
 * (their existence is not public); active ones answer 403.
 */
export async function loadForOwner(
  id: string,
  viewer: Viewer,
  { allowAdmin }: { allowAdmin: boolean },
): Promise<ChargerRow> {
  const row = await load(id);
  if (!row) throw notFound('Charger not found');
  if (isOwner(row, viewer) || (allowAdmin && isAdmin(viewer))) return row;
  if (row.status !== 'ACTIVE') throw notFound('Charger not found');
  throw forbidden('Only the host of this charger can change it.');
}

export async function createCharger(
  hostId: string,
  input: z.output<typeof createChargerSchema>,
): Promise<ChargerDto> {
  const approx = approximateLocation(input);
  const row = await prisma.charger.create({
    data: {
      ...input,
      hostId,
      approxLatitude: approx.latitude,
      approxLongitude: approx.longitude,
    },
    include: CHARGER_INCLUDE,
  });
  return toChargerDto(row, { includePrivate: true });
}

export async function listHostChargers(hostId: string): Promise<ChargerDto[]> {
  const rows = await prisma.charger.findMany({
    where: { hostId },
    include: CHARGER_INCLUDE,
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((row) => toChargerDto(row, { includePrivate: true }));
}

/** Public view of an active charger; owners and admins also see unpublished ones and private details. */
export async function getCharger(id: string, viewer?: Viewer): Promise<ChargerDto> {
  const row = await load(id);
  const privileged = row !== null && (isOwner(row, viewer) || isAdmin(viewer));
  if (!row || (row.status !== 'ACTIVE' && !privileged)) throw notFound('Charger not found');
  return toChargerDto(row, { includePrivate: privileged });
}

/**
 * Applies a partial update, then re-validates the whole charger so cross-field rules
 * (connectors vs AC/DC, power limits, booking lengths) hold after every edit. A moved
 * location gets a fresh approximate point. Prices are snapshotted on bookings (Phase 5),
 * so changes never affect existing ones.
 */
export async function updateCharger(
  id: string,
  viewer: Viewer,
  input: z.output<typeof updateChargerSchema>,
): Promise<ChargerDto> {
  const row = await loadForOwner(id, viewer, { allowAdmin: true });
  const changes = Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  );
  const merged = createChargerSchema.parse({ ...toChargerInput(row), ...changes });

  const moved =
    merged.latitude !== row.latitude.toNumber() || merged.longitude !== row.longitude.toNumber();
  const approx = moved ? approximateLocation(merged) : null;

  const updated = await prisma.charger.update({
    where: { id },
    data: {
      ...merged,
      ...(approx && { approxLatitude: approx.latitude, approxLongitude: approx.longitude }),
    },
    include: CHARGER_INCLUDE,
  });
  return toChargerDto(updated, { includePrivate: true });
}

/** Replaces the weekly schedule. An active charger must keep at least one window. */
export async function setAvailabilityRules(
  id: string,
  viewer: Viewer,
  rules: AvailabilityRule[],
): Promise<ChargerDto> {
  const row = await loadForOwner(id, viewer, { allowAdmin: false });
  if (rules.length === 0 && row.status === 'ACTIVE') {
    throw businessRule(
      'An active charger needs at least one availability window. Deactivate it first to remove them all.',
    );
  }
  await prisma.$transaction([
    prisma.availabilityRule.deleteMany({ where: { chargerId: id } }),
    prisma.availabilityRule.createMany({ data: rules.map((rule) => ({ ...rule, chargerId: id })) }),
  ]);
  return toChargerDto((await load(id)) ?? row, { includePrivate: true });
}

/**
 * Load Guard: the host's sanctioned load and busy hours. When the charger plus the home's
 * peak use would pass the sanctioned load, those hours close for bookings. Null turns it off.
 */
export async function setLoadGuard(
  id: string,
  viewer: Viewer,
  guard: LoadGuard | null,
): Promise<ChargerDto> {
  await loadForOwner(id, viewer, { allowAdmin: false });
  const updated = await prisma.charger.update({
    where: { id },
    data: loadGuardColumns(guard),
    include: CHARGER_INCLUDE,
  });
  return toChargerDto(updated, { includePrivate: true });
}

/** DRAFT or INACTIVE → ACTIVE. Needs at least one availability window. */
export async function publishCharger(id: string, viewer: Viewer): Promise<ChargerDto> {
  const row = await loadForOwner(id, viewer, { allowAdmin: false });
  if (row.status === 'ACTIVE') throw invalidTransition('This charger is already published.');
  if (row.status === 'SUSPENDED') {
    throw businessRule('This charger was suspended by an administrator and cannot be published.');
  }
  if (row.availabilityRules.length === 0) {
    throw businessRule('Add at least one weekly availability window before publishing.', [
      { path: 'availabilityRules', message: 'Add at least one availability window' },
    ]);
  }
  // Conditional update: a concurrent status change (e.g. an admin suspension) wins.
  const { count } = await prisma.charger.updateMany({
    where: { id, status: row.status },
    data: { status: 'ACTIVE', hostConfirmedAvailableAt: new Date() },
  });
  if (count === 0) throw invalidTransition('The charger changed meanwhile. Reload and try again.');
  return toChargerDto((await load(id)) ?? row, { includePrivate: true });
}

/**
 * ACTIVE → INACTIVE: hidden from search and closed to new bookings. Existing bookings stand;
 * the host cancels any they cannot honour, one by one, so each cancellation is attributed.
 */
export async function deactivateCharger(id: string, viewer: Viewer): Promise<ChargerDto> {
  const row = await loadForOwner(id, viewer, { allowAdmin: false });
  if (row.status !== 'ACTIVE')
    throw invalidTransition('Only a published charger can be deactivated.');
  const { count } = await prisma.charger.updateMany({
    where: { id, status: 'ACTIVE' },
    data: { status: 'INACTIVE' },
  });
  if (count === 0) throw invalidTransition('The charger changed meanwhile. Reload and try again.');
  return toChargerDto((await load(id)) ?? row, { includePrivate: true });
}

/** "Still available as listed": feeds Availability Confidence (Phase 8). */
export async function confirmAvailability(id: string, viewer: Viewer): Promise<ChargerDto> {
  const row = await loadForOwner(id, viewer, { allowAdmin: false });
  if (row.status !== 'ACTIVE') throw invalidTransition('Publish the charger first.');
  const updated = await prisma.charger.update({
    where: { id },
    data: { hostConfirmedAvailableAt: new Date() },
    include: CHARGER_INCLUDE,
  });
  return toChargerDto(updated, { includePrivate: true });
}
