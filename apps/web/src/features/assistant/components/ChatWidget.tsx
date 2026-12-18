import { ASSISTANT_MAX_USER_TEXT } from '@ev-share/shared';
import { BotMessageSquare, SendHorizontal, X } from 'lucide-react';
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from 'cn';
import {
  type ChatEntry,
  entryId,
  firstName,
  historyForServer,
  settleProposal,
  withReply,
} from '../conversation';
import { useAssistantChat, useConfirmProposal } from '../hooks';
import { ProposalCard } from './ProposalCard';

const SUGGESTIONS = ['Find a charger near Baner, Pune', 'Show my upcoming bookings'];

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.';

/**
 * ChargeMate: a floating chat button for signed-in users. Full screen on phones, a panel on
 * larger screens. The conversation lives only in this component, so it is gone after sign-out
 * or a reload.
 */
export function ChatWidget({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [draft, setDraft] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const chat = useAssistantChat();
  const confirm = useConfirmProposal();
  const navigate = useNavigate();
  const launcherRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Keep the newest message in view.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [entries.length, chat.isPending, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Render the closed state first: on phones the button is hidden while the chat is open.
  const close = useCallback(() => {
    flushSync(() => setOpen(false));
    launcherRef.current?.focus();
  }, []);

  // Escape closes the chat wherever the focus is (a pressed suggestion button disappears).
  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);

  const send = (text: string) => {
    const message = text.trim();
    if (!message || chat.isPending) return;
    const mine: ChatEntry = { id: entryId(), role: 'user', text: message };
    const next = [...entries, mine];
    setEntries(next);
    setDraft('');
    inputRef.current?.focus();
    chat.mutate(historyForServer(next), {
      onSuccess: ({ reply, proposal }) => setEntries((now) => withReply(now, reply, proposal)),
      // Give the message back so the user can send it again.
      onError: () => {
        setEntries((now) => now.filter((e) => e.id !== mine.id));
        setDraft(message);
      },
    });
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    send(draft);
  };

  // Enter sends; Shift+Enter starts a new line.
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(draft);
    }
  };

  const confirmProposal = (entry: ChatEntry) => {
    if (!entry.proposal) return;
    setConfirming(entry.id);
    confirm.mutate(entry.proposal.id, {
      onSuccess: (booking) => {
        const note =
          booking.status === 'PENDING'
            ? 'Request sent. The host will accept or decline it; you will get a notification.'
            : 'Booked! Your booking is confirmed.';
        setEntries((now) => settleProposal(now, entry.id, 'booked', note));
        setOpen(false);
        void navigate(`/bookings/${booking.id}`);
      },
    });
  };

  const cancelProposal = (entry: ChatEntry) =>
    setEntries((now) => settleProposal(now, entry.id, 'cancelled', 'Okay, I did not book it.'));

  return (
    <>
      <Button
        ref={launcherRef}
        size="icon-lg"
        aria-label="Open ChargeMate chat"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className={cn(
          'fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 size-14 rounded-full shadow-lg',
          open && 'hidden sm:inline-flex',
        )}
      >
        <BotMessageSquare className="size-6" aria-hidden="true" />
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label="ChargeMate chat"
          className="fixed inset-0 z-50 flex flex-col bg-background sm:inset-auto sm:right-4 sm:bottom-22 sm:h-[min(36rem,calc(100dvh-8rem))] sm:w-96 sm:overflow-hidden sm:rounded-xl sm:border sm:shadow-xl"
        >
          <header className="flex items-center gap-3 border-b px-4 py-3">
            <span className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground">
              <BotMessageSquare className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold">ChargeMate</h2>
              <p className="text-xs text-muted-foreground">Finds, checks and books chargers</p>
            </div>
            <Button variant="ghost" size="icon" aria-label="Close chat" onClick={close}>
              <X aria-hidden="true" />
            </Button>
          </header>

          <div
            ref={listRef}
            role="log"
            aria-live="polite"
            className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
          >
            <Bubble role="assistant">
              Hi {firstName(name)}! I can find chargers near a place, check their free times and set
              up a booking for you to confirm.
            </Bubble>
            {entries.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((text) => (
                  <Button key={text} size="sm" variant="outline" onClick={() => send(text)}>
                    {text}
                  </Button>
                ))}
              </div>
            )}
            {entries.map((entry) => (
              <Bubble key={entry.id} role={entry.role}>
                {entry.text}
                {entry.proposal && entry.proposalState && (
                  <ProposalCard
                    proposal={entry.proposal}
                    state={entry.proposalState}
                    pending={confirm.isPending && confirming === entry.id}
                    error={
                      confirm.isError && confirming === entry.id ? errorText(confirm.error) : null
                    }
                    onConfirm={() => confirmProposal(entry)}
                    onCancel={() => cancelProposal(entry)}
                  />
                )}
              </Bubble>
            ))}
            {chat.isPending && (
              <p className="text-sm text-muted-foreground">
                ChargeMate is thinking
                <span className="motion-safe:animate-pulse">…</span>
              </p>
            )}
          </div>

          <form
            onSubmit={onSubmit}
            className="border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            {chat.isError && (
              <p role="alert" className="mb-2 text-sm text-destructive">
                {errorText(chat.error)}
              </p>
            )}
            <div className="flex items-end gap-2">
              <Textarea
                ref={inputRef}
                rows={1}
                value={draft}
                maxLength={ASSISTANT_MAX_USER_TEXT}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Ask ChargeMate…"
                aria-label="Message ChargeMate"
                className="max-h-32 min-h-10 resize-none"
              />
              <Button
                type="submit"
                size="icon"
                aria-label="Send"
                disabled={chat.isPending || draft.trim() === ''}
              >
                <SendHorizontal aria-hidden="true" />
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Messages are sent to Google Gemini. Don’t share private details.
            </p>
          </form>
        </div>
      )}
    </>
  );
}

function Bubble({ role, children }: { role: ChatEntry['role']; children: ReactNode }) {
  const mine = role === 'user';
  return (
    <div className={cn('flex', mine && 'justify-end')}>
      <div
        className={cn(
          'max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap',
          mine ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
        )}
      >
        <span className="sr-only">{mine ? 'You: ' : 'ChargeMate: '}</span>
        {children}
      </div>
    </div>
  );
}
