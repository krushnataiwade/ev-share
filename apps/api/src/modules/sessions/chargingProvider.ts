import {
  type ChargerType,
  type ChargingMode,
  DEFAULT_EFFICIENCY,
  type SessionEndReason,
  type SimulationParams,
  type SimulationProgress,
  simulateSession,
} from '@ev-share/shared';

/** The stored inputs of a session, as numbers. */
export interface SessionInputs {
  startedAt: Date;
  simulationSpeed: number;
  assumedPowerKw: number;
  efficiency: number;
  battery: { capacityKwh: number; startSocPct: number; targetSocPct: number } | null;
}

export interface StartRequest {
  now: Date;
  charger: { chargerType: ChargerType; powerKw: number };
  vehicle: { batteryCapacityKwh: number; maxAcKw: number; maxDcKw: number | null } | null;
  socs: { startSocPct: number; targetSocPct: number } | null;
  simulationSpeed: number;
}

export interface FinalValues {
  endedAt: Date;
  endReason: SessionEndReason;
  progress: SimulationProgress;
}

/**
 * How EV Share talks to a charger (ADR-11). Only the simulated provider exists; a hardware
 * provider (OCPP) would read real meter values behind the same three calls.
 */
export interface ChargingProvider {
  readonly mode: ChargingMode;
  start(request: StartRequest): SessionInputs;
  progress(session: SessionInputs, bookingEndAt: Date, now: Date): SimulationProgress;
  /**
   * The values to freeze when a session ends at `at` for `reason`. A session that had already
   * finished by itself keeps its own end time and reason.
   */
  stop(session: SessionInputs, bookingEndAt: Date, at: Date, reason: SessionEndReason): FinalValues;
}

const params = (session: SessionInputs, bookingEndAt: Date): SimulationParams => ({
  startedAt: session.startedAt,
  bookingEndAt,
  speed: session.simulationSpeed,
  powerKw: session.assumedPowerKw,
  efficiency: session.efficiency,
  battery: session.battery,
});

export const simulatedChargingProvider: ChargingProvider = {
  mode: 'SIMULATED',

  start({ now, charger, vehicle, socs, simulationSpeed }) {
    // The car limits the power as in the estimator: its AC onboard charger, or its DC peak.
    const vehicleKw = !vehicle
      ? null
      : charger.chargerType === 'AC'
        ? vehicle.maxAcKw
        : vehicle.maxDcKw;
    const assumedPowerKw =
      vehicleKw !== null && vehicleKw < charger.powerKw ? vehicleKw : charger.powerKw;
    return {
      startedAt: now,
      simulationSpeed,
      assumedPowerKw,
      efficiency: DEFAULT_EFFICIENCY[charger.chargerType],
      battery: vehicle && socs ? { capacityKwh: vehicle.batteryCapacityKwh, ...socs } : null,
    };
  },

  progress(session, bookingEndAt, now) {
    return simulateSession(params(session, bookingEndAt), now);
  },

  stop(session, bookingEndAt, at, reason) {
    const progress = simulateSession(params(session, bookingEndAt), at);
    return progress.finished
      ? {
          endedAt: progress.finishesAt,
          endReason: progress.finishReason,
          progress: simulateSession(params(session, bookingEndAt), progress.finishesAt),
        }
      : { endedAt: at, endReason: reason, progress };
  },
};
