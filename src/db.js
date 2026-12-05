// Lapisan data (IndexedDB lewat Dexie). Semua logika stok ada di sini supaya bisa dites.
import Dexie from 'dexie';
import { kunciTanggal, rupiah } from './format.js';

export const db = new Dexie('ksatria-pos');

db.version(1).stores({
  items: '++id, nama, tipe, kategori, barcode, aktif',
  transaksi: '++id, nomor, waktu',
  pengaturan: 'kunci',
});

// Versi 2: tabel terpisah untuk PIN. Sengaja TIDAK ikut backup/pulihkan, supaya hash PIN
// tidak keluar dari HP dan memulihkan backup lama tidak bisa dipakai untuk melepas PIN.
db.version(2).stores({
  keamanan: 'kunci',
});

// Versi 3: Order Kerja (pekerjaan yang dititipkan pelanggan, bisa dibayar DP dulu).
db.version(3).stores({
  orders: '++id, nomor, status, dibuat',
});

// Versi 4: pengeluaran (beli material, listrik, makan, dst) untuk kas harian dan laba bersih.
db.version(4).stores({
  pengeluaran: '++id, waktu',
});

/** Pengaturan awal: data toko KOSONG, diisi sendiri oleh pemilik di menu Pengaturan. */
export const DEFAULT_PENGATURAN = {
  namaToko: '',
  alamat: '',
  telepon: '',
  instagram: '',
  tiktok: '',
  footerStruk: '',
  lebarKertas: 58,
  kategoriJasa: ['Korter', 'Bubut', 'Frais', 'Press', 'Las', 'Lainnya'],
  backupTerakhir: null,
};

export async function getPengaturan() {
  const o = { ...DEFAULT_PENGATURAN };
  for (const r of await db.pengaturan.toArray()) {
    if (r.kunci in DEFAULT_PENGATURAN) o[r.kunci] = r.nilai;
  }
  return o;
}

/** Simpan sebagian pengaturan (kunci yang tidak dikenal diabaikan). */
export async function ubahPengaturan(parsial) {
  const rows = Object.keys(parsial)
    .filter((k) => k in DEFAULT_PENGATURAN)
    .map((k) => ({ kunci: k, nilai: parsial[k] }));
  await db.pengaturan.bulkPut(rows);
}

// ---------- Barang (jasa & sparepart) ----------

const bulat = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? n : 0;
};

export function normalisasiItem(d) {
  const nama = String(d.nama ?? '').trim();
  if (!nama) throw new Error('Nama wajib diisi');
  const tipe = d.tipe === 'jasa' ? 'jasa' : 'sparepart';
  const hargaJual = bulat(d.hargaJual);
  if (hargaJual < 0) throw new Error('Harga tidak boleh minus');
  if (tipe === 'sparepart' && hargaJual <= 0) throw new Error('Harga jual sparepart wajib diisi');
  const item = {
    nama,
    tipe,
    kategori: String(d.kategori ?? '').trim(),
    barcode: String(d.barcode ?? '').trim(),
    satuan: String(d.satuan ?? '').trim() || (tipe === 'jasa' ? 'kali' : 'pcs'),
    hargaBeli: tipe === 'sparepart' ? bulat(d.hargaBeli) : 0,
    hargaJual,
    stok: tipe === 'sparepart' && d.stok !== undefined ? bulat(d.stok) : 0,
    stokMin: tipe === 'sparepart' ? bulat(d.stokMin) : 0,
    aktif: d.aktif !== false,
    catatan: String(d.catatan ?? '').trim(),
  };
  if (item.hargaBeli < 0) throw new Error('Harga beli tidak boleh minus');
  if (item.stok < 0) throw new Error('Stok tidak boleh minus');
  if (item.stokMin < 0) throw new Error('Stok minimum tidak boleh minus');
  return item;
}

/**
 * Tambah (id kosong) atau ubah barang.
 * Mengubah barang TIDAK mereset stok: bila `stok` tidak dikirim, stok lama dipertahankan.
 */
export async function simpanItem(data, id) {
  const item = normalisasiItem(data);
  return db.transaction('rw', db.items, async () => {
    if (item.barcode) {
      const dobel = await db.items.where('barcode').equals(item.barcode).first();
      if (dobel && dobel.id !== id) throw new Error(`Barcode sudah dipakai "${dobel.nama}"`);
    }
    if (id == null) return db.items.add(item);
    const lama = await db.items.get(id);
    if (!lama) throw new Error('Barang tidak ditemukan');
    if (data.stok === undefined && item.tipe === 'sparepart' && lama.tipe === 'sparepart') {
      item.stok = lama.stok;
    }
    await db.items.update(id, item);
    return id;
  });
}

export async function hapusItem(id) {
  // Riwayat transaksi menyimpan salinan nama & harga, jadi aman dihapus.
  await db.items.delete(id);
}

/** Stok masuk (belanja barang). Menambah, bukan menimpa. Mengembalikan stok baru. */
export async function tambahStok(id, jumlah, hargaBeli) {
  const n = Number(jumlah);
  if (!Number.isInteger(n) || n < 1) throw new Error('Jumlah stok masuk harus angka bulat minimal 1');
  return db.transaction('rw', db.items, async () => {
    const it = await db.items.get(id);
    if (!it) throw new Error('Barang tidak ditemukan');
    if (it.tipe !== 'sparepart') throw new Error('Jasa tidak punya stok');
    const ubah = { stok: it.stok + n };
    if (Number.isInteger(hargaBeli) && hargaBeli > 0) ubah.hargaBeli = hargaBeli;
    await db.items.update(id, ubah);
    return ubah.stok;
  });
}

// ---------- Transaksi ----------

/**
 * Simpan transaksi tunai. Semuanya dalam SATU transaksi database:
 * jika ada satu saja yang gagal (stok kurang, uang kurang, dst.) tidak ada yang tersimpan
 * dan stok tidak berubah. Stok sparepart dikurangi hanya setelah semua pemeriksaan lolos.
 * Jasa tidak pernah menyentuh stok.
 *
 * baris: [{ itemId, qty, harga }]  (harga boleh beda dari harga master)
 */
export async function buatTransaksi({ baris, bayar, pelanggan = '', catatan = '', waktu = new Date() }) {
  if (!Array.isArray(baris) || baris.length === 0) throw new Error('Keranjang masih kosong');

  return db.transaction('rw', db.items, db.transaksi, db.pengaturan, async () => {
    const barang = await db.items.bulkGet(baris.map((b) => b.itemId));
    const butuh = new Map(); // itemId -> total qty sparepart yang dibutuhkan

    const lines = baris.map((b, i) => {
      const it = barang[i];
      if (!it) throw new Error('Ada barang yang sudah dihapus dari daftar. Hapus dari keranjang lalu coba lagi.');
      if (!it.aktif) throw new Error(`"${it.nama}" sedang nonaktif`);
      const qty = Number(b.qty);
      if (!Number.isInteger(qty) || qty < 1) throw new Error(`Jumlah "${it.nama}" tidak valid`);
      const harga = Number(b.harga);
      if (!Number.isInteger(harga) || harga < 0) throw new Error(`Harga "${it.nama}" tidak valid`);
      if (it.tipe === 'sparepart') butuh.set(it.id, (butuh.get(it.id) || 0) + qty);
      return {
        itemId: it.id,
        nama: it.nama,
        tipe: it.tipe,
        satuan: it.satuan,
        qty,
        harga,
        hargaBeli: it.hargaBeli || 0,
        subtotal: qty * harga,
      };
    });

    for (const [id, perlu] of butuh) {
      const it = barang.find((x) => x && x.id === id);
      if (it.stok < perlu) throw new Error(`Stok "${it.nama}" tidak cukup (sisa ${it.stok})`);
    }

    const total = lines.reduce((s, l) => s + l.subtotal, 0);
    const bayarInt = Number(bayar);
    if (!Number.isInteger(bayarInt) || bayarInt < total) throw new Error('Uang bayar kurang dari total');

    // Semua pemeriksaan lolos -> baru kurangi stok sparepart.
    for (const [id, perlu] of butuh) {
      const it = barang.find((x) => x && x.id === id);
      await db.items.update(id, { stok: it.stok - perlu });
    }

    const kunci = `counter:${kunciTanggal(waktu)}`;
    const cacah = await db.pengaturan.get(kunci);
    const urut = (cacah?.nilai || 0) + 1;
    await db.pengaturan.put({ kunci, nilai: urut });

    const rec = {
      nomor: `KSP-${kunciTanggal(waktu)}-${String(urut).padStart(3, '0')}`,
      waktu: waktu.toISOString(),
      pelanggan: String(pelanggan).trim(),
      catatan: String(catatan).trim(),
      baris: lines,
      total,
      bayar: bayarInt,
      kembalian: bayarInt - total,
      metode: 'tunai',
      status: 'lunas',
    };
    rec.id = await db.transaksi.add(rec);
    return rec;
  });
}

// ---------- Backup & pulihkan ----------

export async function eksporData() {
  const [items, transaksi, orders, pengeluaran, pengaturan] = await Promise.all([
    db.items.toArray(),
    db.transaksi.toArray(),
    db.orders.toArray(),
    db.pengeluaran.toArray(),
    db.pengaturan.toArray(),
  ]);
  return { aplikasi: 'ksatria-pos', versi: 3, diekspor: new Date().toISOString(), items, transaksi, orders, pengeluaran, pengaturan };
}

const itemValid = (x) => x && typeof x === 'object' && typeof x.nama === 'string' && (x.tipe === 'jasa' || x.tipe === 'sparepart');
const trxValid = (x) => x && typeof x === 'object' && typeof x.nomor === 'string' && Array.isArray(x.baris) && Number.isFinite(x.total);
const orderValid = (x) =>
  x && typeof x === 'object' && typeof x.nomor === 'string' && typeof x.status === 'string' && Array.isArray(x.baris) && Array.isArray(x.pembayaran);
const keluarValid = (x) => x && typeof x === 'object' && typeof x.waktu === 'string' && Number.isInteger(x.jumlah) && x.jumlah > 0;
const setValid = (x) => x && typeof x === 'object' && typeof x.kunci === 'string';

/**
 * MENGGANTI semua data dengan isi file backup. Diperiksa dulu, baru dihapus.
 * Backup lama (versi 1) tidak punya order kerja: order yang ada di HP ikut diganti (jadi kosong).
 */
export async function imporData(data) {
  if (!data || data.aplikasi !== 'ksatria-pos' || !Array.isArray(data.items) || !Array.isArray(data.transaksi) || !Array.isArray(data.pengaturan)) {
    throw new Error('File ini bukan backup KSATRIA POS');
  }
  const orders = data.orders === undefined ? [] : data.orders;
  const pengeluaran = data.pengeluaran === undefined ? [] : data.pengeluaran;
  if (
    !Array.isArray(orders) ||
    !Array.isArray(pengeluaran) ||
    !pengeluaran.every(keluarValid) ||
    !data.items.every(itemValid) ||
    !data.transaksi.every(trxValid) ||
    !orders.every(orderValid) ||
    !data.pengaturan.every(setValid)
  ) {
    throw new Error('Isi file backup rusak atau tidak lengkap. Data tidak diubah.');
  }
  await db.transaction('rw', db.items, db.transaksi, db.orders, db.pengeluaran, db.pengaturan, async () => {
    await Promise.all([db.items.clear(), db.transaksi.clear(), db.orders.clear(), db.pengeluaran.clear(), db.pengaturan.clear()]);
    await db.pengeluaran.bulkAdd(pengeluaran);
    await db.items.bulkAdd(data.items);
    await db.transaksi.bulkAdd(data.transaksi);
    await db.orders.bulkAdd(orders);
    await db.pengaturan.bulkAdd(data.pengaturan);
  });
  return { items: data.items.length, transaksi: data.transaksi.length, orders: orders.length, pengeluaran: pengeluaran.length };
}

// ---------- Pengeluaran ----------

export const KATEGORI_KELUAR = ['Bahan/material', 'Listrik & air', 'Makan & minum', 'Gaji/upah', 'Peralatan', 'Lainnya'];

/** Catat uang keluar. data: { jumlah, kategori, catatan?, metode: 'tunai'|'transfer' } */
export async function catatPengeluaran(data, waktu = new Date()) {
  const jumlah = Number(data.jumlah);
  if (!Number.isInteger(jumlah) || jumlah < 1) throw new Error('Jumlah harus angka bulat minimal Rp1');
  if (data.metode !== 'tunai' && data.metode !== 'transfer') throw new Error('Pilih metode: tunai atau transfer');
  const kategori = String(data.kategori ?? '').trim() || 'Lainnya';
  return db.pengeluaran.add({ waktu: waktu.toISOString(), jumlah, kategori, catatan: String(data.catatan ?? '').trim(), metode: data.metode });
}

export const hapusPengeluaran = (id) => db.pengeluaran.delete(id);

// ---------- Kunci PIN ----------
// PIN 4-6 angka, disimpan sebagai hash PBKDF2 + garam acak (bukan PIN asli).
// Ini menahan orang yang meminjam/menemukan HP, bukan pengaman penuh: orang yang
// menguasai browser dengan alat pengembang bisa melewatinya.

const PIN_ITERASI = 150000;
const MAKS_SALAH = 5; // setelah 5 kali salah beruntun, harus menunggu (30 dtk, lalu berlipat, maks 10 menit)

const biner = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));
const dariBiner = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function hashPin(pin, garam, iterasi = PIN_ITERASI) {
  const bahan = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: garam, iterations: iterasi, hash: 'SHA-256' }, bahan, 256));
}

function samaAman(a, b) {
  if (a.length !== b.length) return false;
  let beda = 0;
  for (let i = 0; i < a.length; i++) beda |= a[i] ^ b[i];
  return beda === 0;
}

export async function infoPin() {
  const r = await db.keamanan.get('pin');
  return r ? { panjang: r.panjang } : null;
}

export async function aturPin(pin) {
  if (!/^\d{4,6}$/.test(String(pin))) throw new Error('PIN harus 4 sampai 6 angka');
  const garam = crypto.getRandomValues(new Uint8Array(16));
  const hash = await hashPin(String(pin), garam);
  await db.transaction('rw', db.keamanan, async () => {
    await db.keamanan.put({ kunci: 'pin', garam: biner(garam), hash: biner(hash), iterasi: PIN_ITERASI, panjang: String(pin).length });
    await db.keamanan.delete('percobaan');
  });
}

export async function hapusPin() {
  await db.keamanan.bulkDelete(['pin', 'percobaan']);
}

/**
 * Periksa PIN. Hasil: { ok: true } | { ok: false, sisa } | { ok: false, tunggu } (detik).
 * Percobaan salah dicatat di database, jadi menutup lalu membuka ulang aplikasi tidak mengulang hitungan.
 */
export async function cekPin(pin, sekarang = Date.now()) {
  const rec = await db.keamanan.get('pin');
  if (!rec) return { ok: true };
  const cob = (await db.keamanan.get('percobaan')) || { kunci: 'percobaan', gagal: 0, sampai: 0 };
  if (cob.sampai > sekarang) return { ok: false, tunggu: Math.ceil((cob.sampai - sekarang) / 1000) };

  const hash = await hashPin(String(pin), dariBiner(rec.garam), rec.iterasi);
  if (samaAman(hash, dariBiner(rec.hash))) {
    await db.keamanan.delete('percobaan');
    return { ok: true };
  }
  const gagal = cob.gagal + 1;
  if (gagal >= MAKS_SALAH) {
    const detik = Math.min(30 * 2 ** (gagal - MAKS_SALAH), 600);
    await db.keamanan.put({ kunci: 'percobaan', gagal, sampai: sekarang + detik * 1000 });
    return { ok: false, tunggu: detik };
  }
  await db.keamanan.put({ kunci: 'percobaan', gagal, sampai: 0 });
  return { ok: false, sisa: MAKS_SALAH - gagal };
}

/** Jalan keluar bila lupa PIN: hapus SEMUA data di HP ini (pulihkan dari file backup sesudahnya). */
export async function resetSemuaData() {
  try {
    localStorage.removeItem('ksatria.keranjang');
  } catch {
    /* abaikan */
  }
  await db.delete();
  location.reload();
}

// ---------- Order Kerja ----------
//
// Aturan (sudah disepakati):
// - Status kerja (baru/dikerjakan/selesai/diambil/batal) TERPISAH dari status bayar (belum/dp/lunas; dihitung dari pembayaran).
// - DP boleh berkali-kali, tunai atau transfer. Tidak ada bon/kredit: order baru boleh diserahkan setelah LUNAS.
// - Stok sparepart TIDAK berkurang saat order dibuat, saat DP, atau saat dibayar. Stok berkurang hanya lewat
//   ambilSparepart() yaitu ketika barangnya benar-benar dipakai untuk pekerjaan itu.
// - Batal: stok hanya kembali sebanyak yang benar-benar dikembalikan ke rak (dipilih eksplisit per baris).
// - Semua operasi atomik: gagal di tengah jalan = tidak ada yang berubah.

export const STATUS_KERJA = ['baru', 'dikerjakan', 'selesai', 'diambil', 'batal'];
const TERBUKA = ['baru', 'dikerjakan', 'selesai']; // masih bisa diubah
const BISA_PAKAI = ['baru', 'dikerjakan']; // ambil/kembalikan sparepart hanya di dua status ini

export const totalOrder = (o) => o.baris.reduce((s, b) => s + b.qty * b.harga, 0);
export const dibayarOrder = (o) => o.pembayaran.reduce((s, p) => s + p.jumlah, 0);
export const sisaOrder = (o) => totalOrder(o) - dibayarOrder(o);

/** 'belum' | 'dp' | 'lunas' (dihitung, bukan disimpan, supaya tidak bisa tidak sinkron) */
export function statusBayar(o) {
  const dibayar = dibayarOrder(o);
  if (dibayar <= 0) return 'belum';
  return dibayar >= totalOrder(o) && totalOrder(o) > 0 ? 'lunas' : 'dp';
}

const intPositif = (v) => Number.isInteger(v) && v >= 1;

/** Validasi + catat satu pembayaran pada `rec` (objek order di memori). Dipakai buatOrder & bayarOrder. */
function terapkanBayar(rec, data, waktu) {
  if (!TERBUKA.includes(rec.status)) throw new Error('Order ini sudah ditutup, tidak menerima pembayaran');
  const total = totalOrder(rec);
  if (total <= 0) throw new Error('Isi harga dulu sebelum menerima pembayaran');
  const sisa = total - dibayarOrder(rec);
  if (sisa <= 0) throw new Error('Order sudah lunas');
  const jumlah = Number(data.jumlah);
  if (!intPositif(jumlah)) throw new Error('Jumlah bayar harus angka bulat minimal Rp1');
  if (jumlah > sisa) throw new Error(`Jumlah melebihi sisa tagihan (${rupiah(sisa)})`);
  if (data.metode !== 'tunai' && data.metode !== 'transfer') throw new Error('Pilih metode bayar: tunai atau transfer');

  const catat = { pid: (rec.seqPembayaran || 0) + 1, waktu: waktu.toISOString(), jumlah, metode: data.metode, jenis: jumlah === sisa ? 'pelunasan' : 'dp', catatan: String(data.catatan ?? '').trim() };
  if (data.metode === 'tunai' && data.diterima !== undefined && data.diterima !== null && data.diterima !== '' && Number(data.diterima) !== 0) {
    const diterima = Number(data.diterima);
    if (!Number.isInteger(diterima) || diterima < jumlah) throw new Error('Uang diterima kurang dari jumlah bayar');
    catat.diterima = diterima;
    catat.kembalian = diterima - jumlah;
  }
  rec.seqPembayaran = catat.pid;
  rec.pembayaran = [...rec.pembayaran, catat];
}

/**
 * Buat order baru (id kosong) atau ubah order (id diisi) dengan MENGGANTI isi baris.
 * data: { pelanggan, telepon, catatan, baris: [{ bid?, itemId, qty, harga }], dp?: { jumlah, metode, diterima } }
 * Baris lama dikenali dari `bid`; baris tanpa bid dianggap baru. `dp` hanya berlaku saat order dibuat.
 */
export async function simpanOrder(data, id, waktu = new Date()) {
  const pelanggan = String(data.pelanggan ?? '').trim();
  if (!pelanggan) throw new Error('Nama pelanggan wajib diisi');
  if (!Array.isArray(data.baris) || data.baris.length === 0) throw new Error('Tambahkan minimal satu jasa atau sparepart');

  return db.transaction('rw', db.items, db.orders, db.pengaturan, async () => {
    const lama = id != null ? await db.orders.get(id) : null;
    if (id != null && !lama) throw new Error('Order tidak ditemukan');
    if (lama && !TERBUKA.includes(lama.status)) throw new Error('Order yang sudah diambil atau dibatalkan tidak bisa diubah');

    const lamaMap = new Map((lama?.baris || []).map((b) => [b.bid, b]));
    const dipakai = new Set();
    let seq = lama?.seqBaris || 0;
    const baris = [];

    for (const b of data.baris) {
      const qty = Number(b.qty);
      const harga = Number(b.harga);
      if (!intPositif(qty)) throw new Error('Jumlah harus angka bulat minimal 1');
      if (!Number.isInteger(harga) || harga < 0) throw new Error('Harga tidak valid');

      if (b.bid != null) {
        const asal = lamaMap.get(b.bid);
        if (!asal) throw new Error('Baris order tidak dikenal');
        dipakai.add(b.bid);
        if (asal.tipe === 'sparepart' && qty < asal.terpakai) {
          throw new Error(`Jumlah "${asal.nama}" tidak boleh di bawah yang sudah diambil dari stok (${asal.terpakai})`);
        }
        if (lama.status === 'selesai' && qty !== asal.qty) throw new Error('Order selesai: hanya harga yang boleh diubah');
        baris.push({ ...asal, qty, harga });
      } else {
        if (lama && lama.status === 'selesai') {
          throw new Error('Order selesai tidak bisa ditambah barang. Kembalikan status ke "Dikerjakan" dulu.');
        }
        const it = await db.items.get(b.itemId);
        if (!it) throw new Error('Ada barang yang sudah dihapus dari daftar');
        if (!it.aktif) throw new Error(`"${it.nama}" sedang nonaktif`);
        seq += 1;
        baris.push({ bid: seq, itemId: it.id, nama: it.nama, tipe: it.tipe, satuan: it.satuan, qty, harga, hargaBeli: it.hargaBeli || 0, terpakai: 0 });
      }
    }

    for (const [bid, asal] of lamaMap) {
      if (dipakai.has(bid)) continue;
      if (lama.status === 'selesai') throw new Error('Order selesai tidak bisa dikurangi barangnya. Kembalikan status ke "Dikerjakan" dulu.');
      if (asal.terpakai > 0) throw new Error(`"${asal.nama}" sudah diambil dari stok. Kembalikan ke stok dulu sebelum dihapus dari order.`);
    }

    const rec = lama
      ? { ...lama }
      : { dibuat: waktu.toISOString(), status: 'baru', pembayaran: [], seqPembayaran: 0, riwayatStatus: [{ status: 'baru', waktu: waktu.toISOString() }] };
    rec.pelanggan = pelanggan;
    rec.telepon = String(data.telepon ?? '').trim();
    rec.catatan = String(data.catatan ?? '').trim();
    rec.baris = baris;
    rec.seqBaris = seq;
    rec.diubah = waktu.toISOString();

    if (lama && totalOrder(rec) < dibayarOrder(rec)) {
      throw new Error(`Total tidak boleh lebih kecil dari uang yang sudah dibayar (${rupiah(dibayarOrder(rec))})`);
    }

    if (!lama) {
      const kunci = `counterOK:${kunciTanggal(waktu)}`;
      const cacah = await db.pengaturan.get(kunci);
      const urut = (cacah?.nilai || 0) + 1;
      rec.nomor = `OK-${kunciTanggal(waktu)}-${String(urut).padStart(3, '0')}`;
      if (data.dp && Number(data.dp.jumlah) > 0) terapkanBayar(rec, data.dp, waktu); // gagal di sini = order tidak jadi dibuat
      await db.pengaturan.put({ kunci, nilai: urut });
      return db.orders.add(rec);
    }
    await db.orders.put(rec);
    return id;
  });
}

/** Terima pembayaran (DP atau pelunasan). data: { jumlah, metode: 'tunai'|'transfer', diterima?, catatan? } */
export async function bayarOrder(id, data, waktu = new Date()) {
  return db.transaction('rw', db.orders, async () => {
    const rec = await db.orders.get(id);
    if (!rec) throw new Error('Order tidak ditemukan');
    terapkanBayar(rec, data, waktu);
    await db.orders.put(rec);
    return rec;
  });
}

/** Sparepart benar-benar dipakai untuk pekerjaan ini -> stok berkurang. Satu-satunya jalan stok berkurang lewat order. */
export async function ambilSparepart(id, bid, qty) {
  return db.transaction('rw', db.items, db.orders, async () => {
    const rec = await db.orders.get(id);
    if (!rec) throw new Error('Order tidak ditemukan');
    if (!BISA_PAKAI.includes(rec.status)) throw new Error('Sparepart hanya bisa diambil saat order berstatus Baru atau Dikerjakan');
    const b = rec.baris.find((x) => x.bid === bid);
    if (!b) throw new Error('Baris order tidak ditemukan');
    if (b.tipe !== 'sparepart') throw new Error('Jasa tidak punya stok');
    if (!intPositif(qty)) throw new Error('Jumlah harus angka bulat minimal 1');
    if (b.terpakai + qty > b.qty) throw new Error(`Melebihi jumlah di order (${b.qty - b.terpakai} lagi yang belum diambil)`);
    const it = await db.items.get(b.itemId);
    if (!it) throw new Error('Barang sudah dihapus dari daftar');
    if (it.stok < qty) throw new Error(`Stok "${it.nama}" tidak cukup (sisa ${it.stok})`);
    await db.items.update(it.id, { stok: it.stok - qty });
    b.terpakai += qty;
    await db.orders.put(rec);
    return rec;
  });
}

/** Salah ambil / tidak jadi dipakai: kembalikan ke stok. */
export async function kembalikanSparepart(id, bid, qty) {
  return db.transaction('rw', db.items, db.orders, async () => {
    const rec = await db.orders.get(id);
    if (!rec) throw new Error('Order tidak ditemukan');
    if (!BISA_PAKAI.includes(rec.status)) throw new Error('Ubah status ke Dikerjakan dulu sebelum mengembalikan sparepart ke stok');
    const b = rec.baris.find((x) => x.bid === bid);
    if (!b || b.tipe !== 'sparepart') throw new Error('Baris order tidak ditemukan');
    if (!intPositif(qty) || qty > b.terpakai) throw new Error(`Jumlah harus 1 sampai ${b.terpakai} (yang sudah diambil)`);
    const it = await db.items.get(b.itemId);
    if (!it) throw new Error('Barang sudah dihapus dari daftar, tidak bisa dikembalikan ke stok');
    await db.items.update(it.id, { stok: it.stok + qty });
    b.terpakai -= qty;
    await db.orders.put(rec);
    return rec;
  });
}

/** Pindah status kerja: baru <-> dikerjakan <-> selesai -> diambil. Pembatalan lewat batalkanOrder(). */
export async function ubahStatusOrder(id, status, waktu = new Date()) {
  return db.transaction('rw', db.orders, async () => {
    const rec = await db.orders.get(id);
    if (!rec) throw new Error('Order tidak ditemukan');
    if (!TERBUKA.includes(rec.status)) throw new Error('Order yang sudah diambil atau dibatalkan tidak bisa diubah');
    if (!['baru', 'dikerjakan', 'selesai', 'diambil'].includes(status)) throw new Error('Status tidak dikenal');
    if (status === rec.status) return rec;

    if (status === 'selesai' || status === 'diambil') {
      for (const b of rec.baris) {
        if (b.tipe === 'sparepart' && b.terpakai !== b.qty) {
          throw new Error(`Sparepart "${b.nama}" belum diambil dari stok (${b.terpakai}/${b.qty}). Ambil dulu, atau kurangi jumlahnya di order.`);
        }
      }
    }
    if (status === 'diambil') {
      if (rec.status !== 'selesai') throw new Error('Tandai selesai dulu sebelum diserahkan');
      if (statusBayar(rec) !== 'lunas') {
        throw new Error(`Belum lunas, sisa ${rupiah(Math.max(sisaOrder(rec), 0))}. Order baru bisa diserahkan setelah lunas.`);
      }
    }
    rec.status = status;
    rec.riwayatStatus = [...(rec.riwayatStatus || []), { status, waktu: waktu.toISOString() }];
    await db.orders.put(rec);
    return rec;
  });
}

/**
 * Batalkan order.
 * data: { kembali: { [bid]: jumlahKembaliKeStok }, danaBatal?: 'dikembalikan'|'ditahan', metodeRefund?, alasan? }
 * - Untuk setiap sparepart yang sudah diambil, `kembali[bid]` WAJIB diisi (0 sampai jumlah terpakai).
 *   Hanya jumlah itu yang menambah stok. Tidak ada pengembalian otomatis.
 * - Bila sudah ada pembayaran, `danaBatal` wajib: 'dikembalikan' (dicatat sebagai pengembalian dana, mengurangi pemasukan)
 *   atau 'ditahan' (tetap jadi pemasukan).
 */
export async function batalkanOrder(id, data = {}, waktu = new Date()) {
  return db.transaction('rw', db.items, db.orders, async () => {
    const rec = await db.orders.get(id);
    if (!rec) throw new Error('Order tidak ditemukan');
    if (!TERBUKA.includes(rec.status)) throw new Error('Order yang sudah diambil atau dibatalkan tidak bisa dibatalkan');

    const kembali = data.kembali || {};
    const tambahStokPer = [];
    for (const b of rec.baris) {
      if (b.tipe !== 'sparepart' || b.terpakai <= 0) continue;
      const n = kembali[b.bid];
      if (n === undefined || n === null || n === '') throw new Error(`Tentukan berapa "${b.nama}" yang dikembalikan ke stok (0 sampai ${b.terpakai})`);
      if (!Number.isInteger(n) || n < 0 || n > b.terpakai) throw new Error(`Jumlah kembali "${b.nama}" harus 0 sampai ${b.terpakai}`);
      if (n > 0) {
        const it = await db.items.get(b.itemId);
        if (!it) throw new Error(`"${b.nama}" sudah dihapus dari daftar, tidak bisa dikembalikan ke stok. Isi 0.`);
        tambahStokPer.push([it, n]);
      }
      b.dikembalikan = n;
    }

    const dibayar = dibayarOrder(rec);
    const batal = { waktu: waktu.toISOString(), alasan: String(data.alasan ?? '').trim() };
    if (dibayar > 0) {
      if (data.danaBatal !== 'dikembalikan' && data.danaBatal !== 'ditahan') {
        throw new Error(`Sudah ada pembayaran ${rupiah(dibayar)}. Pilih: dikembalikan ke pelanggan atau ditahan.`);
      }
      batal.danaBatal = data.danaBatal;
      if (data.danaBatal === 'dikembalikan') {
        const metode = data.metodeRefund === 'transfer' ? 'transfer' : 'tunai';
        const pid = (rec.seqPembayaran || 0) + 1;
        rec.seqPembayaran = pid;
        rec.pembayaran = [...rec.pembayaran, { pid, waktu: waktu.toISOString(), jumlah: -dibayar, metode, jenis: 'refund', catatan: 'Pengembalian dana karena order dibatalkan' }];
      }
    }

    for (const [it, n] of tambahStokPer) await db.items.update(it.id, { stok: it.stok + n });
    rec.status = 'batal';
    rec.batal = batal;
    rec.riwayatStatus = [...(rec.riwayatStatus || []), { status: 'batal', waktu: waktu.toISOString() }];
    await db.orders.put(rec);
    return rec;
  });
}
