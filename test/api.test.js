import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';

// Use a throwaway database file, never the real one.
const tmp = mkdtempSync(path.join(os.tmpdir(), 'dastarkhwan-'));
process.env.DB_FILE = path.join(tmp, 'db.json');
process.env.NODE_ENV = 'test';

const { createApp } = await import('../src/app.js');
const { db } = await import('../src/db/index.js');
const { LocalDB } = await import('../src/db/localdb.js');

let server;
let base;
let token;

const call = async (method, url, body, auth = false) => {
  const res = await fetch(base + url, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(auth ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
};

before(async () => {
  await db.init();
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(() => {
  server.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe('LocalDB', () => {
  test('rolls back when a transaction throws', async () => {
    const file = path.join(tmp, 'rollback.json');
    const store = new LocalDB(file, () => ({ items: [] }));
    await store.init();
    await store.insert('items', { id: 1 });
    await assert.rejects(
      store.transaction((draft) => {
        draft.items.push({ id: 2 });
        throw new Error('boom');
      }),
    );
    assert.equal(store.collection('items').length, 1);
  });

  test('runs overlapping writes one after another', async () => {
    const file = path.join(tmp, 'queue.json');
    const store = new LocalDB(file, () => ({ n: { id: 'n', value: 0 } }));
    await store.init();
    await Promise.all(
      Array.from({ length: 20 }, () =>
        store.transaction((draft) => {
          draft.n.value += 1;
        }),
      ),
    );
    assert.equal(store.doc('n').value, 20);
  });
});

describe('guest flow', () => {
  test('menu is public and hides the PIN hash', async () => {
    const { status, data } = await call('GET', '/menu');
    assert.equal(status, 200);
    assert.ok(data.items.length > 10);
    assert.equal(data.settings.pinHash, undefined);
  });

  test('order totals come from the server, not the browser', async () => {
    const { data: menu } = await call('GET', '/menu');
    const dish = menu.items[0];
    const { status, data } = await call('POST', '/orders', {
      table: 3,
      items: [{ id: dish.id, qty: 2 }],
      pay: 'Cash at table',
      price: 1, // ignored
    });
    assert.equal(status, 201);
    assert.equal(data.total, Math.round(dish.price * 2 * 1.05));
    assert.equal(data.status, 'pending'); // waits for admin approval
  });

  test('rejects unknown dishes and unknown tables', async () => {
    const bad = await call('POST', '/orders', { table: 3, items: [{ id: 'nope', qty: 1 }] });
    assert.equal(bad.status, 400);
    const noTable = await call('POST', '/orders', { table: 99, items: [{ id: 'm1', qty: 1 }] });
    assert.equal(noTable.status, 400);
  });

  test('staff routes need a login', async () => {
    assert.equal((await call('GET', '/orders')).status, 401);
    assert.equal((await call('GET', '/admin/stats/overview')).status, 401);
  });
});

describe('staff flow', () => {
  test('wrong PIN is refused, right PIN returns a token', async () => {
    assert.equal((await call('POST', '/auth/login', { pin: '0000' })).status, 401);
    const ok = await call('POST', '/auth/login', { pin: '1234' });
    assert.equal(ok.status, 200);
    token = ok.data.token;
  });

  test('an order moves from approval to the kitchen to served, in order', async () => {
    const { data: list } = await call('GET', '/orders', undefined, true);
    const id = list[0].id;
    assert.equal(list[0].status, 'pending');
    // the kitchen cannot start an order the admin has not approved
    assert.equal((await call('PATCH', `/orders/${id}/status`, { status: 'preparing' }, true)).status, 409);
    assert.equal((await call('PATCH', `/orders/${id}/status`, { status: 'served' }, true)).status, 409);
    for (const status of ['new', 'preparing', 'ready', 'served']) {
      const res = await call('PATCH', `/orders/${id}/status`, { status }, true);
      assert.equal(res.status, 200);
      assert.equal(res.data.status, status);
    }
  });

  test('overview counts accepted orders only', async () => {
    const pendingOrder = await call('POST', '/orders', { table: 2, items: [{ id: 'm3', qty: 1 }] });
    const { data } = await call('GET', '/admin/stats/overview', undefined, true);
    assert.equal(data.ordersToday, 1); // the new pending order is not a sale yet
    assert.equal(data.pendingApproval, 1);
    assert.ok(data.revenueToday > 0);
    // admin rejects it
    const rejected = await call('PATCH', `/orders/${pendingOrder.data.id}/status`, { status: 'cancelled' }, true);
    assert.equal(rejected.data.status, 'cancelled');
  });

  test('menu can be edited and a sold-out dish cannot be ordered', async () => {
    const created = await call('POST', '/menu', { name: 'Test Dish', price: 100, cat: 'Mains' }, true);
    assert.equal(created.status, 201);
    const off = await call('PATCH', `/menu/${created.data.id}`, { avail: false }, true);
    assert.equal(off.data.avail, false);
    const order = await call('POST', '/orders', { table: 1, items: [{ id: created.data.id, qty: 1 }] });
    assert.equal(order.status, 409);
    assert.equal((await call('DELETE', `/menu/${created.data.id}`, undefined, true)).status, 204);
  });

  test('a guest can cancel only a new order from the same table', async () => {
    const placed = await call('POST', '/orders', { table: 5, items: [{ id: 'm3', qty: 1 }] });
    const wrongTable = await call('POST', `/orders/${placed.data.id}/cancel`, { table: 6 });
    assert.equal(wrongTable.status, 403);
    const ok = await call('POST', `/orders/${placed.data.id}/cancel`, { table: 5 });
    assert.equal(ok.data.status, 'cancelled');
  });
});

describe('photos', () => {
  // a real 1x1 PNG
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  const upload = async (id, body, type = 'image/png', auth = true) =>
    fetch(`${base}/menu/${id}/image`, {
      method: 'POST',
      headers: { 'Content-Type': type, ...(auth ? { Authorization: `Bearer ${token}` } : {}) },
      body,
    });

  test('staff can upload a photo and it is served', async () => {
    const res = await upload('m3', png);
    assert.equal(res.status, 200);
    const item = await res.json();
    assert.match(item.image, /^\/uploads\/m3-.*\.png$/);
    const file = await fetch(base.replace('/api', '') + item.image);
    assert.equal(file.status, 200);
    assert.equal(file.headers.get('content-type'), 'image/png');
  });

  test('uploading again replaces and deletes the old file', async () => {
    const first = await (await fetch(`${base}/menu`)).json();
    const oldPath = first.items.find((m) => m.id === 'm3').image;
    const res = await upload('m3', png);
    const item = await res.json();
    assert.notEqual(item.image, oldPath);
    const gone = await fetch(base.replace('/api', '') + oldPath);
    assert.equal(gone.status, 404);
  });

  test('rejects fake images, missing login and unknown dishes', async () => {
    assert.equal((await upload('m3', Buffer.from('this is not an image at all'))).status, 400);
    assert.equal((await upload('m3', png, 'image/png', false)).status, 401);
    assert.equal((await upload('nope', png)).status, 404);
    assert.equal((await upload('m3', png, 'text/html')).status, 400);
  });

  test('photo can be an https link but not another kind of link', async () => {
    const ok = await call('PATCH', '/menu/m4', { image: 'https://example.com/a.jpg' }, true);
    assert.equal(ok.status, 200);
    const bad = await call('PATCH', '/menu/m4', { image: 'javascript:alert(1)' }, true);
    assert.equal(bad.status, 400);
    const bad2 = await call('PATCH', '/menu/m4', { image: 'http://example.com/a.jpg' }, true);
    assert.equal(bad2.status, 400);
  });
});

describe('approval setting', () => {
  test('with approval turned off, orders go straight to the kitchen', async () => {
    await call('PUT', '/admin/settings', { requireApproval: false }, true);
    const order = await call('POST', '/orders', { table: 1, items: [{ id: 'm3', qty: 1 }] });
    assert.equal(order.data.status, 'new');
    await call('PUT', '/admin/settings', { requireApproval: true }, true);
    const next = await call('POST', '/orders', { table: 1, items: [{ id: 'm3', qty: 1 }] });
    assert.equal(next.data.status, 'pending');
  });
});
