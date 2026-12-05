import 'fake-indexeddb/auto';
import { beforeEach, expect, test, vi } from 'vitest';
import { db, simpanItem } from '../src/db.js';
import { masuk, kirimBarang, ambilBarang } from '../src/awan.js';

let server, modal, peran;
const simpan = new Map();
vi.stubGlobal('localStorage', { getItem: (k) => simpan.get(k) ?? null, setItem: (k, v) => simpan.set(k, v), removeItem: (k) => simpan.delete(k) });
vi.stubGlobal('fetch', async (url, o) => {
  const u = new URL(url);
  const body = o.body && JSON.parse(o.body);
  let d = [];
  if (u.pathname.includes('/auth/')) d = { access_token: 't', refresh_token: 'r', expires_in: 3600, user: { id: 'u', email: 'a@b.c' } };
  else if (u.pathname.endsWith('profil')) d = [{ nama: 'A', peran, aktif: true }];
  else {
    const [t, k] = u.pathname.endsWith('barang_modal') ? [modal, 'barang_id'] : [server, 'id'];
    if (o.method === 'POST') body.forEach((b) => t.set(b[k], b));
    else d = [...t.values()];
  }
  return new Response(JSON.stringify(d));
});

beforeEach(async () => {
  server = new Map();
  modal = new Map();
  peran = 'owner';
  await db.items.clear();
  await masuk('a@b.c', 'x');
});

const busi = { nama: 'Busi', tipe: 'sparepart', hargaJual: 20000, hargaBeli: 12000, stok: 5 };

test('kirim dua kali tidak menggandakan', async () => {
  await simpanItem(busi);
  await kirimBarang();
  await kirimBarang();
  expect(server.size).toBe(1);
  expect([...modal.values()][0].harga_beli).toBe(12000);
});

test('ambil di HP kosong, lalu ambil lagi tidak menggandakan', async () => {
  await simpanItem(busi);
  await kirimBarang();
  await db.items.clear();
  await ambilBarang();
  await ambilBarang();
  const l = await db.items.toArray();
  expect(l).toHaveLength(1);
  expect(l[0]).toMatchObject({ stok: 5, hargaBeli: 12000 });
});

test('barang bernama sama di HP lain disatukan', async () => {
  await simpanItem(busi);
  await kirimBarang();
  await db.items.clear();
  await simpanItem(busi);
  await kirimBarang();
  expect(server.size).toBe(1);
});

test('admin tidak bisa kirim, dan tidak menerima harga modal', async () => {
  await simpanItem(busi);
  await kirimBarang();
  await db.items.clear();
  peran = 'admin';
  await expect(kirimBarang()).rejects.toThrow('owner');
  await ambilBarang();
  expect((await db.items.toArray())[0].hargaBeli).toBe(0);
});
