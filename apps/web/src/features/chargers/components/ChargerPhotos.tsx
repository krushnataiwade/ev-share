import {
  type ChargerDto,
  IMAGE_MIME_TYPES,
  MAX_CHARGER_IMAGES,
  MAX_IMAGE_BYTES,
} from '@ev-share/shared';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { type ChangeEvent, useId, useRef, useState } from 'react';
import { FormError } from '@/components/form';
import { Button } from '@/components/ui/button';
import { assetUrl } from '@/lib/api';
import { useRemoveChargerImage, useUploadChargerImages } from '../hooks';

const ACCEPT = ['.jpg', '.jpeg', '.png', '.webp', ...IMAGE_MIME_TYPES].join(',');
const MAX_MB = MAX_IMAGE_BYTES / (1024 * 1024);

/** The same limits the server enforces, checked first so nobody waits for a doomed upload. */
function checkFiles(files: File[], room: number): string | null {
  if (files.length > room) {
    return room === 0
      ? `You already have ${MAX_CHARGER_IMAGES} photos. Remove one to add another.`
      : `You can add ${room} more photo${room === 1 ? '' : 's'} (${MAX_CHARGER_IMAGES} at most).`;
  }
  for (const file of files) {
    if (!(IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
      return `"${file.name}" is not a JPEG, PNG or WebP photo.`;
    }
    if (file.size > MAX_IMAGE_BYTES) return `"${file.name}" is larger than ${MAX_MB} MB.`;
  }
  return null;
}

/** Listing photos: add several at once, remove any; the first one is the cover. */
export function ChargerPhotos({ charger }: { charger: ChargerDto }) {
  const hintId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const upload = useUploadChargerImages();
  const remove = useRemoveChargerImage();

  const images = charger.images;
  const room = MAX_CHARGER_IMAGES - images.length;

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = ''; // picking the same file again should still trigger a change
    if (files.length === 0) return;
    const error = checkFiles(files, room);
    setProblem(error);
    remove.reset();
    if (!error) upload.mutate({ id: charger.id, files });
  };

  return (
    <div className="flex flex-col gap-4">
      {images.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          No photos yet. A clear photo of the charger and the parking spot helps drivers find it and
          trust the listing.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {images.map((image, index) => (
            <li key={image.id} className="relative overflow-hidden rounded-lg border bg-muted">
              <img
                src={assetUrl(image.url)}
                alt={`Photo ${index + 1} of ${charger.title}`}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover"
              />
              {index === 0 && (
                <span className="absolute top-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-xs font-medium shadow-sm">
                  Cover
                </span>
              )}
              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                aria-label={`Remove photo ${index + 1}`}
                disabled={remove.isPending}
                onClick={() => {
                  setProblem(null);
                  upload.reset();
                  remove.mutate({ id: charger.id, imageId: image.id });
                }}
                className="absolute top-2 right-2 shadow-sm"
              >
                {remove.isPending && remove.variables.imageId === image.id ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <X aria-hidden="true" />
                )}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {problem && <p className="text-sm font-medium text-destructive">{problem}</p>}
      <FormError error={upload.error} title="Could not add the photos" />
      <FormError error={remove.error} title="Could not remove the photo" />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {/* The button is the control; the file input only opens the system picker. */}
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          tabIndex={-1}
          onChange={onPick}
          data-testid="photo-input"
        />
        <Button
          type="button"
          variant="outline"
          aria-describedby={hintId}
          onClick={() => input.current?.click()}
          disabled={upload.isPending || room === 0}
        >
          {upload.isPending ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : (
            <ImagePlus aria-hidden="true" />
          )}
          {upload.isPending ? 'Uploading…' : 'Add photos'}
        </Button>
        <p id={hintId} className="text-xs text-muted-foreground">
          {images.length} of {MAX_CHARGER_IMAGES} · JPEG, PNG or WebP up to {MAX_MB} MB each.
          Location data is removed from photos before they are stored.
        </p>
      </div>
    </div>
  );
}
