import type { ChargerDto } from '@ev-share/shared';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ok, testCharger } from '@/test/fixtures';
import { chargerKeys } from '../hooks';
import { ChargerPhotos } from './ChargerPhotos';

const image = (n: number) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  url: `/api/v1/files/chargers/${testCharger.id}/photo-${n}.webp`,
});

/** Renders the photos from the query cache, as the manage page does. */
function Harness() {
  const charger = useQuery<ChargerDto>({ queryKey: chargerKeys.detail(testCharger.id) });
  return charger.data ? <ChargerPhotos charger={charger.data} /> : null;
}

function renderPhotos(images = testCharger.images) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  client.setQueryData(chargerKeys.detail(testCharger.id), { ...testCharger, images });
  render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  );
  // applyAccept: false, so the browser-side checks themselves are what is tested.
  return userEvent.setup({ applyAccept: false });
}

const jpeg = (name = 'bay.jpg', size = 1000) =>
  new File([new Uint8Array(size)], name, { type: 'image/jpeg' });
const picker = () => screen.getByTestId('photo-input');

describe('ChargerPhotos', () => {
  it('uploads the picked photos and shows them, the first as the cover', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(ok({ ...testCharger, images: [image(1), image(2)] }, 201));
    vi.stubGlobal('fetch', fetchMock);
    const user = renderPhotos();
    expect(screen.getByText(/No photos yet/)).toBeInTheDocument();

    await user.upload(picker(), [jpeg('a.jpg'), jpeg('b.jpg')]);

    expect(await screen.findByAltText(`Photo 1 of ${testCharger.title}`)).toHaveAttribute(
      'src',
      image(1).url,
    );
    expect(screen.getByAltText(`Photo 2 of ${testCharger.title}`)).toBeInTheDocument();
    expect(screen.getByText('Cover')).toBeInTheDocument();
    expect(screen.getByText(/2 of 8/)).toBeInTheDocument();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/v1/chargers/${testCharger.id}/images`);
    expect(init.method).toBe('POST');
    const sent = (init.body as FormData).getAll('images') as File[];
    expect(sent.map((file) => file.name)).toEqual(['a.jpg', 'b.jpg']);
  });

  it('checks type, size and the 8-photo limit before uploading anything', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const user = renderPhotos([1, 2, 3, 4, 5, 6, 7].map(image));

    await user.upload(picker(), [new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' })]);
    expect(screen.getByText('"logo.svg" is not a JPEG, PNG or WebP photo.')).toBeInTheDocument();

    await user.upload(picker(), [jpeg('huge.jpg', 5 * 1024 * 1024 + 1)]);
    expect(screen.getByText('"huge.jpg" is larger than 5 MB.')).toBeInTheDocument();

    await user.upload(picker(), [jpeg('a.jpg'), jpeg('b.jpg')]);
    expect(screen.getByText('You can add 1 more photo (8 at most).')).toBeInTheDocument();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('removes a photo and disables adding when the listing is full', async () => {
    const full = [1, 2, 3, 4, 5, 6, 7, 8].map(image);
    const fetchMock = vi.fn().mockResolvedValue(ok({ ...testCharger, images: full.slice(1) }));
    vi.stubGlobal('fetch', fetchMock);
    const user = renderPhotos(full);
    expect(screen.getByRole('button', { name: 'Add photos' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Remove photo 1' }));

    expect(await screen.findByRole('button', { name: 'Add photos' })).toBeEnabled();
    expect(screen.getAllByRole('img')).toHaveLength(7);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/v1/chargers/${testCharger.id}/images/${image(1).id}`);
    expect(init.method).toBe('DELETE');
  });
});
