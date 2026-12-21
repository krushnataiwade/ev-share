/** What a host confirms before publishing a charger (terms of use, “Hosts”). */
export const SAFETY_CHECKS = [
  'The socket or charger is properly earthed and on its own circuit with an MCB and an RCCB (earth-leakage breaker).',
  'Sockets, plugs and cables are in good condition: no cracks, scorch marks or loose fittings.',
  'Drivers plug in directly: no extension cords or multi-plug adapters.',
  'The spot is dry, ventilated and clear of anything that can burn.',
  'I own the charger or have permission (including my society’s, if needed) to share it.',
] as const;
