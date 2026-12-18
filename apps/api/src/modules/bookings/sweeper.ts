import type { Clock } from '../../lib/clock';
import { logger } from '../../lib/logger';
import { settleDueBookings } from './lifecycle';

/**
 * Applies time-driven transitions (expiry, no-show, auto-complete) every minute. Reads settle
 * their own bookings too, so the sweeper only keeps notifications timely. Returns a stop
 * function. Not started in tests, which call `settleDueBookings` with a fixed clock.
 */
export function startBookingSweeper(clock: Clock, intervalMs = 60_000): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const changed = await settleDueBookings(clock.now());
      if (changed > 0) logger.info({ changed }, 'Booking sweeper applied due transitions');
    } catch (err) {
      logger.error({ err }, 'Booking sweeper failed');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
