import { createApp } from './app';

/**
 * Entry point on Vercel (serverless). The Express app is the request handler. There is no
 * sweeper here: due booking changes are applied when bookings are read (ADR-10).
 */
export default createApp();
