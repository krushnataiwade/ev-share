import { Download, Share } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isAppleMobile, isInstalled, useInstallPrompt } from '@/lib/pwa';

/** "Install the app" where the browser offers it; on iPhone, how to add it from Share. */
export function InstallApp() {
  const install = useInstallPrompt();
  if (isInstalled()) return null;

  if (install) {
    return (
      <Button variant="outline" size="sm" onClick={() => void install()}>
        <Download aria-hidden="true" />
        Install the app
      </Button>
    );
  }
  if (isAppleMobile()) {
    return (
      <p className="flex items-center gap-1.5">
        Install the app: tap <Share className="size-4" aria-hidden="true" />
        <span className="sr-only">Share</span> then “Add to Home Screen”.
      </p>
    );
  }
  return null;
}
