import type { BookingDto } from '@ev-share/shared';
import { Check, Copy, DoorOpen, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { QrCode } from '@/components/QrCode';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/**
 * Society gate pass: a link for the security guard, who opens it without an account. It shows
 * the driver's first name, the vehicle and number, and whether the pass is valid right now.
 */
export function GatePassCard({ booking }: { booking: BookingDto }) {
  const [copied, setCopied] = useState(false);
  if (!booking.gatePassPath) return null;
  const url = `${window.location.origin}${booking.gatePassPath}`;
  const isHost = booking.viewerRole === 'HOST';
  const message = `EV Share gate pass for ${booking.driver.name.split(' ')[0]} at ${booking.charger.title}: ${url}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="flex items-center gap-2">
            <DoorOpen className="size-5 text-primary" aria-hidden="true" />
            Society gate pass
          </h2>
        </CardTitle>
        <CardDescription>
          {isHost
            ? 'Send this to your society guard so the driver is let in without a call to you.'
            : 'Show this at the society gate, or send it to the host to forward to the guard.'}{' '}
          It works without signing in and stops working when the booking ends or is cancelled.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <QrCode
          value={url}
          label="Gate pass QR code"
          className="size-36 shrink-0 rounded-md border"
        />
        <div className="flex w-full flex-col gap-3">
          <p className="rounded-md border bg-muted/40 px-3 py-2 font-mono text-xs break-all">
            {url}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(message)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle aria-hidden="true" />
                Share on WhatsApp
              </a>
            </Button>
            <Button variant="outline" onClick={() => void copy()}>
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            <Button asChild variant="ghost">
              <a href={booking.gatePassPath} target="_blank" rel="noopener noreferrer">
                Preview
              </a>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
