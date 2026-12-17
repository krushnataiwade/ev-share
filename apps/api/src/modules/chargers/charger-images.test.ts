import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { type ChargerDto, MAX_IMAGE_BYTES } from '@ev-share/shared';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { prisma } from '../../lib/prisma';
import { LOCAL_FILES_PATH, localStorage } from '../../lib/storage';
import { createSignedInUser } from '../../../tests/helpers/auth';
import { as, createCharger, createHost } from '../../../tests/helpers/chargers';
import { resetDatabase } from '../../../tests/helpers/db';

const app = createApp();

beforeEach(async () => {
  await resetDatabase();
  await rm(localStorage.root, { recursive: true, force: true });
});
afterAll(async () => {
  await rm(localStorage.root, { recursive: true, force: true });
  await prisma.$disconnect();
});

const photo = (width = 40, height = 30) =>
  sharp({ create: { width, height, channels: 3, background: { r: 10, g: 90, b: 80 } } })
    .jpeg()
    .toBuffer();

/** Where a local-storage URL lives on disk. */
const fileFor = (url: string) => join(localStorage.root, url.slice(LOCAL_FILES_PATH.length + 1));

async function upload(token: string, chargerId: string, files: { name: string; data: Buffer }[]) {
  const req = request(app).post(`/api/v1/chargers/${chargerId}/images`).set(as(token));
  for (const file of files) req.attach('images', file.data, file.name);
  return req;
}

async function hostWithCharger({ publish = false } = {}) {
  const host = await createHost(app);
  const charger = await createCharger(app, host.accessToken, { publish });
  return { host, charger };
}

describe('POST /chargers/:id/images', () => {
  it('stores photos as metadata-free WebP and serves them with safe headers', async () => {
    const { host, charger } = await hostWithCharger({ publish: true });
    const res = await upload(host.accessToken, charger.id, [
      { name: 'bay.jpg', data: await photo() },
      {
        name: 'socket.png',
        data: await sharp(await photo())
          .png()
          .toBuffer(),
      },
    ]);

    expect(res.status).toBe(201);
    const images = (res.body.data as ChargerDto).images;
    expect(images).toHaveLength(2);
    for (const image of images) {
      expect(image.url).toMatch(
        new RegExp(`^${LOCAL_FILES_PATH}/chargers/${charger.id}/[0-9a-f-]{36}\\.webp$`),
      );
      expect(existsSync(fileFor(image.url))).toBe(true);
    }

    const served = await request(app).get(images[0]!.url);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(served.headers['cache-control']).toContain('immutable');

    // Photos are part of the public listing, in upload order.
    const publicView = await request(app).get(`/api/v1/chargers/${charger.id}`);
    expect(publicView.body.data.images).toEqual(images);
  });

  it('keeps at most 8 photos per charger', async () => {
    const { host, charger } = await hostWithCharger();
    const data = await photo();
    const seven = Array.from({ length: 7 }, (_, i) => ({ name: `p${i}.jpg`, data }));
    expect((await upload(host.accessToken, charger.id, seven)).status).toBe(201);

    const tooMany = await upload(host.accessToken, charger.id, [
      { name: 'a.jpg', data },
      { name: 'b.jpg', data },
    ]);
    expect(tooMany.status).toBe(422);
    expect(tooMany.body.error.code).toBe('BUSINESS_RULE_VIOLATION');
    expect(await prisma.chargerImage.count()).toBe(7);

    expect((await upload(host.accessToken, charger.id, [{ name: 'c.jpg', data }])).status).toBe(
      201,
    );
    expect(await prisma.chargerImage.count()).toBe(8);
  });

  it('rejects files over 5 MB and files that are not photos, storing nothing', async () => {
    const { host, charger } = await hostWithCharger();

    const big = Buffer.concat([await photo(), Buffer.alloc(MAX_IMAGE_BYTES)]);
    const tooBig = await upload(host.accessToken, charger.id, [{ name: 'big.jpg', data: big }]);
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    const mixed = await upload(host.accessToken, charger.id, [
      { name: 'good.jpg', data: await photo() },
      { name: 'evil.jpg', data: Buffer.from('<script>alert(1)</script>') },
    ]);
    expect(mixed.status).toBe(400);
    expect(mixed.body.error.details).toEqual([
      { path: 'images', message: '"evil.jpg" is not a JPEG, PNG or WebP photo.' },
    ]);

    const none = await upload(host.accessToken, charger.id, []);
    expect(none.status).toBe(400);

    expect(await prisma.chargerImage.count()).toBe(0);
    expect(existsSync(join(localStorage.root, 'chargers', charger.id))).toBe(false);
  });

  it('lets only the host upload', async () => {
    const { charger } = await hostWithCharger({ publish: true });
    const data = await photo();
    const other = await createHost(app, 'Other Host');
    const admin = await createSignedInUser(app, ['USER', 'ADMIN']);

    expect((await upload(other.accessToken, charger.id, [{ name: 'x.jpg', data }])).status).toBe(
      403,
    );
    expect((await upload(admin.accessToken, charger.id, [{ name: 'x.jpg', data }])).status).toBe(
      403,
    );
    const anonymous = await request(app)
      .post(`/api/v1/chargers/${charger.id}/images`)
      .attach('images', data, 'x.jpg');
    expect(anonymous.status).toBe(401);
    expect(await prisma.chargerImage.count()).toBe(0);
  });
});

describe('DELETE /chargers/:id/images/:imageId', () => {
  it('removes the photo and its file; admins may remove photos too', async () => {
    const { host, charger } = await hostWithCharger({ publish: true });
    const data = await photo();
    const uploaded = await upload(host.accessToken, charger.id, [
      { name: 'a.jpg', data },
      { name: 'b.jpg', data },
    ]);
    const [first, second] = (uploaded.body.data as ChargerDto).images;

    const removed = await request(app)
      .delete(`/api/v1/chargers/${charger.id}/images/${first!.id}`)
      .set(as(host.accessToken));
    expect(removed.status).toBe(200);
    expect(removed.body.data.images).toEqual([second]);
    expect(existsSync(fileFor(first!.url))).toBe(false);
    expect((await request(app).get(first!.url)).status).toBe(404);

    const admin = await createSignedInUser(app, ['USER', 'ADMIN']);
    const byAdmin = await request(app)
      .delete(`/api/v1/chargers/${charger.id}/images/${second!.id}`)
      .set(as(admin.accessToken));
    expect(byAdmin.status).toBe(200);
    expect(byAdmin.body.data.images).toEqual([]);
  });

  it("answers 404 for unknown photos and for another charger's photo, 403 for other hosts", async () => {
    const { host, charger } = await hostWithCharger({ publish: true });
    const other = await hostWithCharger({ publish: true });
    const uploaded = await upload(other.host.accessToken, other.charger.id, [
      { name: 'a.jpg', data: await photo() },
    ]);
    const otherImage = (uploaded.body.data as ChargerDto).images[0]!;

    const unknown = await request(app)
      .delete(`/api/v1/chargers/${charger.id}/images/8d1f5a9e-0b6c-4f3e-9a51-6c2d7e8f9a0b`)
      .set(as(host.accessToken));
    expect(unknown.status).toBe(404);

    const crossCharger = await request(app)
      .delete(`/api/v1/chargers/${charger.id}/images/${otherImage.id}`)
      .set(as(host.accessToken));
    expect(crossCharger.status).toBe(404);

    const notOwner = await request(app)
      .delete(`/api/v1/chargers/${other.charger.id}/images/${otherImage.id}`)
      .set(as(host.accessToken));
    expect(notOwner.status).toBe(403);
    expect(await prisma.chargerImage.count()).toBe(1);
  });
});
