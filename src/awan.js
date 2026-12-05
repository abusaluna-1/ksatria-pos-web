// Sambungan ke Supabase: login + kirim/ambil data barang.
// Publishable key memang boleh ada di aplikasi; data dijaga aturan RLS di database.
// JANGAN PERNAH menaruh secret key / service_role di sini.
import { db, normalisasiItem } from './db.js';

const URL_AWAN = 'https://pwywvchlogntarkkpyjw.supabase.co';
const KUNCI_PUBLIK = 'sb_publishable_0vYm2KSHLos3cP38sWUYBA_w16EEN7i';
const SIMPAN = 'ksatria.sesi';

export function bacaSesi() {
  try {
    return JSON.parse(localStorage.getItem(SIMPAN)) || null;
  } catch {
    return null;
  }
}
const tulisSesi = (s) => (s ? localStorage.setItem(SIMPAN, JSON.stringify(s)) : localStorage.removeItem(SIMPAN));

async function minta(path, { method = 'GET', body, token, prefer } = {}) {
  const headers = { apikey: KUNCI_PUBLIK, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (prefer) headers.Prefer = prefer;
  let r;
  try {
    r = await fetch(URL_AWAN + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Tidak bisa menghubungi server. Cek internet.');
  }
  const teks = await r.text();
  let data = null;
  try {
    data = teks ? JSON.parse(teks) : null;
  } catch {
    /* bukan JSON */
  }
  if (!r.ok) throw new Error(data?.msg || data?.message || data?.error_description || `Server menolak (${r.status})`);
  return data;
}

const dariToken = (t) => ({ token: t.access_token, segar: t.refresh_token, habis: Date.now() + t.expires_in * 1000, uid: t.user.id, email: t.user.email });

export async function masuk(email, password) {
  const s = dariToken(await minta('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email.trim(), password } }));
  const [p] = await minta(`/rest/v1/profil?id=eq.${s.uid}&select=nama,peran,aktif`, { token: s.token });
  if (!p || !p.aktif) throw new Error('Akun ini belum diberi akses (tidak ada di tabel profil).');
  const sesi = { ...s, nama: p.nama, peran: p.peran };
  tulisSesi(sesi);
  return sesi;
}

export const keluar = () => tulisSesi(null);

async function sesiSegar() {
  let s = bacaSesi();
  if (!s) throw new Error('Belum masuk akun');
  if (s.habis - Date.now() < 60_000) {
    s = { ...s, ...dariToken(await minta('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.segar } })) };
    tulisSesi(s);
  }
  // Peran selalu dibaca ulang dari server.
  const [p] = await minta(`/rest/v1/profil?id=eq.${s.uid}&select=peran,aktif`, { token: s.token });
  if (!p || !p.aktif) throw new Error('Akses akun ini sudah dicabut');
  s.peran = p.peran;
  tulisSesi(s);
  return s;
}

async function semua(tabel, token) {
  const hasil = [];
  for (let dari = 0; ; dari += 1000) {
    const bagian = await minta(`/rest/v1/${tabel}?select=*&order=${tabel === 'barang' ? 'id' : 'barang_id'}&limit=1000&offset=${dari}`, { token });
    hasil.push(...bagian);
    if (bagian.length < 1000) return hasil;
  }
}

const kunciNama = (tipe, nama) => `${tipe}|${nama.trim().toLowerCase()}`;

/** Cari pasangan barang: id server, lalu barcode, lalu jenis + nama. */
function pencocok(daftar, ambilId) {
  return (x) =>
    daftar.find((y) => ambilId(y) && ambilId(y) === ambilId(x)) ||
    (x.barcode && daftar.find((y) => y.barcode === x.barcode)) ||
    daftar.find((y) => kunciNama(y.tipe, y.nama) === kunciNama(x.tipe, x.nama));
}

/** HP -> server. Hanya owner. Menimpa data barang di server (termasuk stok). Tidak menghapus. */
export async function kirimBarang() {
  const s = await sesiSegar();
  if (s.peran !== 'owner') throw new Error('Hanya owner yang boleh mengirim data barang');
  const lokal = await db.items.toArray();
  if (!lokal.length) return 0;
  const server = await semua('barang', s.token);
  const cari = pencocok(server.map((b) => ({ ...b, sid: b.id })), (y) => y.sid);
  const dipakai = new Set();
  const pasangan = lokal.map((it) => {
    const cocok = cari(it);
    let sid = cocok?.id || it.sid || crypto.randomUUID();
    if (dipakai.has(sid)) sid = crypto.randomUUID();
    dipakai.add(sid);
    return { it, sid };
  });
  const gabung = 'resolution=merge-duplicates,return=minimal';
  await minta('/rest/v1/barang?on_conflict=id', {
    method: 'POST', token: s.token, prefer: gabung,
    body: pasangan.map(({ it, sid }) => ({
      id: sid, nama: it.nama, tipe: it.tipe, kategori: it.kategori || '', barcode: it.barcode || '', satuan: it.satuan,
      harga_jual: it.hargaJual, stok: it.stok, stok_min: it.stokMin, aktif: it.aktif, catatan: it.catatan || '',
    })),
  });
  await minta('/rest/v1/barang_modal?on_conflict=barang_id', {
    method: 'POST', token: s.token, prefer: gabung,
    body: pasangan.map(({ it, sid }) => ({ barang_id: sid, harga_beli: it.hargaBeli || 0 })),
  });
  await db.transaction('rw', db.items, async () => {
    for (const { it, sid } of pasangan) await db.items.update(it.id, { sid });
  });
  return pasangan.length;
}

/** Server -> HP. Menimpa barang yang cocok (termasuk stok), menambah yang belum ada. Tidak menghapus. */
export async function ambilBarang() {
  const s = await sesiSegar();
  const server = await semua('barang', s.token);
  const modal = new Map();
  if (s.peran === 'owner') for (const m of await semua('barang_modal', s.token)) modal.set(m.barang_id, m.harga_beli);
  await db.transaction('rw', db.items, async () => {
    const lokal = await db.items.toArray();
    const terpakai = new Set();
    for (const b of server) {
      const lama = pencocok(lokal.filter((l) => !terpakai.has(l.id)), (y) => y.sid)({ ...b, sid: b.id });
      const item = normalisasiItem({
        nama: b.nama, tipe: b.tipe, kategori: b.kategori, barcode: b.barcode, satuan: b.satuan, hargaJual: b.harga_jual,
        stok: b.stok, stokMin: b.stok_min, aktif: b.aktif, catatan: b.catatan, hargaBeli: modal.get(b.id) ?? lama?.hargaBeli ?? 0,
      });
      item.sid = b.id;
      if (lama) {
        terpakai.add(lama.id);
        await db.items.update(lama.id, item);
      } else terpakai.add(await db.items.add(item));
    }
  });
  return server.length;
}
