import type { ReactNode } from 'react';
import { Link } from 'react-router';

const UPDATED = '21 December 2026';

function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-10 text-sm leading-relaxed sm:px-6 [&_h2]:pt-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground">Last updated {UPDATED}</p>
      </header>
      <p className="rounded-lg border bg-muted/50 px-3 py-2 text-muted-foreground">
        EV Share is an early preview. Payments and charging sessions are <strong>simulated</strong>:
        no money changes hands through EV Share yet. This page is written in plain language and will
        be reviewed by a lawyer before EV Share takes payments.
      </p>
      {children}
    </article>
  );
}

export function TermsPage() {
  return (
    <LegalPage title="Terms of use">
      <h2>What EV Share is</h2>
      <p>
        EV Share helps people with a home or shop charger (hosts) let EV drivers book time on it. EV
        Share lists chargers and keeps bookings; it does not own, install, inspect or connect to any
        charger.
      </p>
      <h2>Hosts</h2>
      <ul>
        <li>
          You must own the charger or socket, or have the owner’s and (where needed) your society’s
          permission to share it.
        </li>
        <li>
          You are responsible for its electrical safety: a proper earthed socket or charger on its
          own circuit with an MCB and RCCB, in good condition, with no extension cords. You confirm
          this with the safety checklist before publishing.
        </li>
        <li>
          Follow your electricity supplier’s rules. Charge for time (per hour) unless you are
          allowed to sell electricity by the unit.
        </li>
        <li>
          Keep your schedule honest and answer requests on time; cancellations lower reliability.
        </li>
      </ul>
      <h2>Drivers</h2>
      <ul>
        <li>
          Use only the connector and power your vehicle supports, and follow the host’s
          instructions.
        </li>
        <li>
          Arrive in your booked time. A missed booking counts as a no-show and limits new bookings.
        </li>
        <li>Leave the space and equipment as you found them. Report any problem in the app.</li>
      </ul>
      <h2>Safety</h2>
      <p>
        Stop charging and step away if you see sparks, smoke, heat or a damaged cable. In danger,
        call <strong>112</strong>. Report safety problems in the app: a charger with an open safety
        report is hidden until it has been checked.
      </p>
      <h2>Reviews and reports</h2>
      <p>
        Only drivers who completed a booking can review it. Keep reviews about the charger and the
        visit. We may hide reviews or suspend accounts and chargers that break these terms; every
        such action is recorded.
      </p>
      <h2>Liability</h2>
      <p>
        Hosts and drivers deal with each other directly. EV Share is not responsible for damage to
        vehicles, property or people caused by a charger or its use, to the extent the law allows.
      </p>
      <h2>Contact</h2>
      <p>
        Use “Report a problem” on any charger or booking page. See also the{' '}
        <Link to="/privacy" className="text-primary underline">
          privacy notice
        </Link>
        .
      </p>
    </LegalPage>
  );
}

export function PrivacyPage() {
  return (
    <LegalPage title="Privacy notice">
      <h2>What we collect and why</h2>
      <ul>
        <li>
          Account: name, email, optional phone, and a scrambled (hashed) password, to sign you in.
        </li>
        <li>
          Vehicles: make, model, battery and connector, to estimate charging time and cost, and an
          optional vehicle number for the society gate pass.
        </li>
        <li>
          Hosts who turn on Load Guard: the sanctioned load and the home’s busy hours, seen only by
          the host, to close those hours for bookings.
        </li>
        <li>
          Hosts: the charger’s exact address and access notes. These are shown only to a driver with
          a confirmed booking; everyone else sees an approximate area a few hundred metres away.
        </li>
        <li>
          Bookings, check-ins, simulated sessions, reviews and reports, to run the service and keep
          it safe.
        </li>
        <li>
          Photos you upload, including meter photos, are re-saved without location (GPS) or camera
          details.
        </li>
      </ul>
      <h2>What we share</h2>
      <ul>
        <li>A host sees a driver’s name for their bookings, never their email or phone.</li>
        <li>Reviews show only the writer’s first name.</li>
        <li>
          A society gate pass link shows the driver’s first name, the vehicle and its number, the
          host’s name and the booked time to anyone who has the link (meant for the guard). It stops
          working when the booking ends or is cancelled.
        </li>
        <li>
          Meter photos are sent to Google’s Gemini service to read the number on the meter. Nothing
          else is sent with them, and a person always confirms the number before it counts.
        </li>
        <li>
          ChargeMate, the optional chat assistant, sends your messages and your first name to
          Google’s Gemini service to answer them. Do not type personal details into the chat.
        </li>
        <li>
          Place search sends the text you type to OpenStreetMap’s geocoder. Data is stored with our
          hosting providers (Vercel and Neon, in Singapore).
        </li>
        <li>We do not sell your data or show ads.</li>
      </ul>
      <h2>Your choices</h2>
      <ul>
        <li>Edit your profile and cars at any time on the Account page.</li>
        <li>
          Delete your account on the Account page. Your personal details and your chargers’
          addresses are removed; past bookings and reviews stay for the other person’s records,
          shown as “Deleted user”.
        </li>
      </ul>
      <h2>Cookies</h2>
      <p>
        One essential cookie keeps you signed in (secure, not readable by scripts). No tracking or
        advertising cookies.
      </p>
      <p>
        See also the{' '}
        <Link to="/terms" className="text-primary underline">
          terms of use
        </Link>
        .
      </p>
    </LegalPage>
  );
}
