import {
  CalendarClock,
  ChevronDown,
  Heart,
  Inbox,
  ShieldCheck,
  LogOut,
  PlugZap,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuthStore } from '@/stores/auth';
import { useLogout } from '../hooks';

/** Header controls: sign-in links for visitors, an account menu for signed-in users. */
export function UserMenu() {
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const logout = useLogout();

  // Avoid flashing "Sign in" while the session is being restored on page load.
  if (status === 'unknown') return null;

  if (!user) {
    return (
      <nav aria-label="Account" className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link to="/login">Sign in</Link>
        </Button>
        <Button asChild size="sm">
          <Link to="/register">
            <span className="sm:hidden">Sign up</span>
            <span className="hidden sm:inline">Create account</span>
          </Link>
        </Button>
      </nav>
    );
  }

  return (
    // Non-modal: a header menu needs no scroll lock (which also shifts the page sideways).
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="max-w-56"
          aria-label={`Account menu for ${user.name}`}
        >
          <UserRound aria-hidden="true" />
          {/* Icon only on phones, so the header keeps to one line. */}
          <span className="hidden truncate sm:inline">{user.name}</span>
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="flex flex-col">
          <span className="truncate">{user.name}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/account">
            <UserRound aria-hidden="true" />
            Account
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/bookings">
            <CalendarClock aria-hidden="true" />
            My bookings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/favorites">
            <Heart aria-hidden="true" />
            Saved chargers
          </Link>
        </DropdownMenuItem>
        {user.roles.includes('HOST') && (
          <DropdownMenuItem asChild>
            <Link to="/host/bookings">
              <Inbox aria-hidden="true" />
              Booking requests
            </Link>
          </DropdownMenuItem>
        )}
        {user.roles.includes('ADMIN') && (
          <DropdownMenuItem asChild>
            <Link to="/admin">
              <ShieldCheck aria-hidden="true" />
              Admin
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to="/host">
            <PlugZap aria-hidden="true" />
            {user.roles.includes('HOST') ? 'Hosting' : 'Share your charger'}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={logout.isPending} onSelect={() => logout.mutate()}>
          <LogOut aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
