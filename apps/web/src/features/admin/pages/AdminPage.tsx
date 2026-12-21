import { REPORT_CATEGORY_LABELS } from '@ev-share/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { FormError } from '@/components/form';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { timeAgo } from '@/lib/relativeTime';
import { cn } from 'cn';
import { adminApi } from '../api';
import { ActionWithReason } from '../components';
import {
  useAdminChargers,
  useAdminReports,
  useAdminStats,
  useAdminUsers,
  useAuditLogs,
} from '../hooks';

const TABS = ['Overview', 'Reports', 'Users', 'Chargers', 'Audit log'] as const;
type Tab = (typeof TABS)[number];

function Overview() {
  const { data, error } = useAdminStats();
  if (error) return <FormError error={error} title="Could not load the numbers" />;
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const tiles: [string, number, string?][] = [
    ['Users', data.users, `${data.suspendedUsers} suspended`],
    ['Hosts', data.hosts],
    ['Published chargers', data.activeChargers, `${data.suspendedChargers} suspended`],
    ['Bookings', data.bookings.total, `${data.bookings.upcoming} upcoming`],
    ['Completed', data.bookings.completed, `${data.bookings.cancelled} cancelled`],
    ['Open reports', data.openReports],
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {tiles.map(([label, value, hint]) => (
        <div key={label} className="flex flex-col gap-0.5 rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
          {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
        </div>
      ))}
    </dl>
  );
}

function Reports() {
  const [all, setAll] = useState(false);
  const { data, error } = useAdminReports(all);
  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={all}
          onChange={(e) => setAll(e.target.checked)}
          className="size-4 accent-primary"
        />
        Show closed reports too
      </label>
      <FormError error={error} title="Could not load reports" />
      {data?.length === 0 && <p className="text-sm text-muted-foreground">No open reports.</p>}
      <ul className="flex flex-col gap-3">
        {data?.map((report) => (
          <li key={report.id} className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{REPORT_CATEGORY_LABELS[report.category]}</span>
              <Badge variant={report.status === 'OPEN' ? 'destructive' : 'outline'}>
                {report.status.replace('_', ' ').toLowerCase()}
              </Badge>
              <span className="text-muted-foreground">
                by {report.reporterName} · {timeAgo(new Date(report.createdAt))}
              </span>
            </span>
            <p className="whitespace-pre-line">{report.description}</p>
            {report.chargerTitle && report.chargerId && (
              <p className="text-muted-foreground">
                Charger:{' '}
                <Link className="text-primary underline" to={`/chargers/${report.chargerId}`}>
                  {report.chargerTitle}
                </Link>
              </p>
            )}
            {report.reviewText && (
              <p className="text-muted-foreground">Review: “{report.reviewText}”</p>
            )}
            {report.resolutionNote && (
              <p className="text-muted-foreground">Note: {report.resolutionNote}</p>
            )}
            {(report.status === 'OPEN' || report.status === 'UNDER_REVIEW') && (
              <div className="flex flex-wrap gap-2">
                {report.status === 'OPEN' && (
                  <ActionWithReason
                    label="Start review"
                    optional
                    run={(note) =>
                      adminApi.updateReport(report.id, { status: 'UNDER_REVIEW', note })
                    }
                  />
                )}
                <ActionWithReason
                  label="Resolve"
                  optional
                  run={(note) => adminApi.updateReport(report.id, { status: 'RESOLVED', note })}
                />
                <ActionWithReason
                  label="Dismiss"
                  optional
                  run={(note) => adminApi.updateReport(report.id, { status: 'DISMISSED', note })}
                />
                {report.reviewId && (
                  <ActionWithReason
                    label="Hide review"
                    variant="destructive"
                    run={(reason) =>
                      adminApi.setReviewStatus(report.reviewId!, { status: 'HIDDEN', reason })
                    }
                  />
                )}
                {report.chargerId && (
                  <ActionWithReason
                    label="Suspend charger"
                    variant="destructive"
                    run={(reason) =>
                      adminApi.setChargerStatus(report.chargerId!, { status: 'SUSPENDED', reason })
                    }
                  />
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SearchBox({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <Input
      type="search"
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="max-w-sm"
    />
  );
}

function Users() {
  const [q, setQ] = useState('');
  const { data, error } = useAdminUsers(q);
  return (
    <div className="flex flex-col gap-3">
      <SearchBox value={q} onChange={setQ} label="Search by name or email" />
      <FormError error={error} title="Could not load users" />
      <ul className="flex flex-col divide-y rounded-lg border">
        {data?.map((user) => (
          <li key={user.id} className="flex flex-col gap-2 p-3 text-sm">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{user.name}</span>
              <span className="text-muted-foreground">{user.email}</span>
              {user.roles
                .filter((r) => r !== 'USER')
                .map((r) => (
                  <Badge key={r} variant="secondary">
                    {r.toLowerCase()}
                  </Badge>
                ))}
              {user.status === 'SUSPENDED' && <Badge variant="destructive">suspended</Badge>}
            </span>
            <span className="text-xs text-muted-foreground">
              {user.bookings} bookings · {user.chargers} chargers · joined{' '}
              {timeAgo(new Date(user.createdAt))}
            </span>
            {!user.roles.includes('ADMIN') && (
              <div>
                {user.status === 'ACTIVE' ? (
                  <ActionWithReason
                    label="Suspend"
                    variant="destructive"
                    run={(reason) =>
                      adminApi.setUserStatus(user.id, { status: 'SUSPENDED', reason })
                    }
                  />
                ) : (
                  <ActionWithReason
                    label="Reinstate"
                    run={(reason) => adminApi.setUserStatus(user.id, { status: 'ACTIVE', reason })}
                  />
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Chargers() {
  const [q, setQ] = useState('');
  const { data, error } = useAdminChargers(q);
  return (
    <div className="flex flex-col gap-3">
      <SearchBox value={q} onChange={setQ} label="Search by title or city" />
      <FormError error={error} title="Could not load chargers" />
      <ul className="flex flex-col divide-y rounded-lg border">
        {data?.map((charger) => (
          <li key={charger.id} className="flex flex-col gap-2 p-3 text-sm">
            <span className="flex flex-wrap items-center gap-2">
              <Link className="font-medium text-primary underline" to={`/chargers/${charger.id}`}>
                {charger.title}
              </Link>
              <Badge variant={charger.status === 'SUSPENDED' ? 'destructive' : 'outline'}>
                {charger.status.toLowerCase()}
              </Badge>
              {charger.openReports > 0 && (
                <Badge variant="destructive">{charger.openReports} open reports</Badge>
              )}
            </span>
            <span className="text-xs text-muted-foreground">
              {charger.city} · host {charger.hostName} ({charger.hostEmail})
            </span>
            <div>
              {charger.status === 'SUSPENDED' ? (
                <ActionWithReason
                  label="Lift suspension"
                  run={(reason) =>
                    adminApi.setChargerStatus(charger.id, { status: 'INACTIVE', reason })
                  }
                />
              ) : (
                <ActionWithReason
                  label="Suspend"
                  variant="destructive"
                  run={(reason) =>
                    adminApi.setChargerStatus(charger.id, { status: 'SUSPENDED', reason })
                  }
                />
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AuditLog() {
  const { data, error } = useAuditLogs();
  return (
    <div className="flex flex-col gap-3">
      <FormError error={error} title="Could not load the audit log" />
      {data?.length === 0 && <p className="text-sm text-muted-foreground">No admin changes yet.</p>}
      <ol className="flex flex-col divide-y rounded-lg border">
        {data?.map((entry) => (
          <li key={entry.id} className="flex flex-col gap-0.5 p-3 text-sm">
            <span>
              <span className="font-medium">{entry.action.replaceAll('_', ' ').toLowerCase()}</span>{' '}
              <span className="text-muted-foreground">
                by {entry.adminName} · {timeAgo(new Date(entry.createdAt))}
              </span>
            </span>
            <span className="text-xs text-muted-foreground">
              {entry.targetType.toLowerCase()} {entry.targetId.slice(0, 8)}
              {entry.reason && ` · “${entry.reason}”`}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('Overview');
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="text-muted-foreground">
          Every change needs a reason and is written to the audit log.
        </p>
      </div>
      <nav aria-label="Admin sections" className="flex flex-wrap gap-1 border-b">
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            aria-current={tab === name ? 'page' : undefined}
            onClick={() => setTab(name)}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
              tab === name
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {name}
          </button>
        ))}
      </nav>
      {tab === 'Overview' && <Overview />}
      {tab === 'Reports' && <Reports />}
      {tab === 'Users' && <Users />}
      {tab === 'Chargers' && <Chargers />}
      {tab === 'Audit log' && <AuditLog />}
    </div>
  );
}
