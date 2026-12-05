import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  db,
  simpanItem,
  simpanOrder,
  bayarOrder,
  ambilSparepart,
  kembalikanSparepart,
  ubahStatusOrder,
  batalkanOrder,
  totalOrder,
  dibayarOrder,
  sisaOrder,
  statusBayar,
  eksporData,
  imporData,
} from '../src/db.js';
import { orderKeCsv } from '../src/format.js';

const W = new Date(2026, 11, 2, 10, 0, 0);

const sparepart = (nama = 'Bearing 6204', stok = 10, jual = 35000) =>
  simpanItem({ tipe: 'sparepart', nama, hargaBeli: 20000, hargaJual: jual, stok });
const jasa = (nama = 'Bubut poros', jual = 150000) => simpanItem({ tipe: 'jasa', nama, kategori: 'Bubut', hargaJual: jual });
const stok = async (id) => (await db.items.get(id)).stok;
const ambilOrder = (id) => db.orders.get(id);

/** Order standar: 2 bearing (35.000) + 1 bubut (150.000) = Rp220.000 */
async function orderStandar(extra = {}) {
  const sp = await sparepart('Bearing 6204', 10, 35000);
  const js = await jasa('Bubut poros', 150000);
  const id = await simpanOrder(
    { pelanggan: 'Pak Budi', telepon: '0812', catatan: 'Poros pompa', baris: [{ itemId: sp, qty: 2, harga: 35000 }, { itemId: js, qty: 1, harga: 150000 }], ...extra },
    undefined,
    W,
  );
  return { id, sp, js };
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('buat & ubah order', () => {
  it('membuat order: nomor berurutan per hari, snapshot barang, stok TIDAK berubah, status Baru & belum bayar', async () => {
    const { id, sp } = await orderStandar();
    const o = await ambilOrder(id);
    expect(o.nomor).toBe('OK-20261202-001');
    expect(o.status).toBe('baru');
    expect(o.pelanggan).toBe('Pak Budi');
    expect(totalOrder(o)).toBe(220000);
    expect(statusBayar(o)).toBe('belum');
    expect(o.baris[0]).toMatchObject({ nama: 'Bearing 6204', tipe: 'sparepart', qty: 2, harga: 35000, terpakai: 0 });
    expect(await stok(sp)).toBe(10);

    const id2 = await simpanOrder({ pelanggan: 'Ibu Sri', baris: [{ itemId: sp, qty: 1, harga: 35000 }] }, undefined, W);
    const id3 = await simpanOrder({ pelanggan: 'Ibu Sri', baris: [{ itemId: sp, qty: 1, harga: 35000 }] }, undefined, new Date(2026, 11, 3, 8, 0));
    expect((await ambilOrder(id2)).nomor).toBe('OK-20261202-002');
    expect((await ambilOrder(id3)).nomor).toBe('OK-20261203-001');
  });

  it('wajib nama pelanggan dan minimal satu baris; harga 0 boleh (diisi kemudian)', async () => {
    const js = await jasa('Korter', 0);
    await expect(simpanOrder({ pelanggan: '  ', baris: [{ itemId: js, qty: 1, harga: 0 }] })).rejects.toThrow('Nama pelanggan');
    await expect(simpanOrder({ pelanggan: 'A', baris: [] })).rejects.toThrow('minimal satu');
    await expect(simpanOrder({ pelanggan: 'A', baris: [{ itemId: js, qty: 0, harga: 0 }] })).rejects.toThrow('Jumlah');
    await expect(simpanOrder({ pelanggan: 'A', baris: [{ itemId: js, qty: 1, harga: -1 }] })).rejects.toThrow('Harga');
    const id = await simpanOrder({ pelanggan: 'A', baris: [{ itemId: js, qty: 1, harga: 0 }] }, undefined, W);
    expect(totalOrder(await ambilOrder(id))).toBe(0);
  });

  it('menolak barang nonaktif atau sudah dihapus', async () => {
    const sp = await sparepart('A', 5);
    await db.items.update(sp, { aktif: false });
    await expect(simpanOrder({ pelanggan: 'A', baris: [{ itemId: sp, qty: 1, harga: 1000 }] })).rejects.toThrow('nonaktif');
    await db.items.delete(sp);
    await expect(simpanOrder({ pelanggan: 'A', baris: [{ itemId: sp, qty: 1, harga: 1000 }] })).rejects.toThrow('dihapus');
    expect(await db.orders.count()).toBe(0);
  });

  it('mengubah order: nomor tetap, harga & barang bisa diubah di status Baru', async () => {
    const { id, sp } = await orderStandar();
    const sebelum = await ambilOrder(id);
    const sp2 = await sparepart('Seal oli', 5, 12000);
    await simpanOrder(
      {
        pelanggan: 'Pak Budi (CV Maju)',
        baris: [
          { bid: sebelum.baris[0].bid, itemId: sp, qty: 3, harga: 40000 },
          { bid: sebelum.baris[1].bid, itemId: sebelum.baris[1].itemId, qty: 1, harga: 175000 },
          { itemId: sp2, qty: 1, harga: 12000 },
        ],
      },
      id,
      W,
    );
    const o = await ambilOrder(id);
    expect(o.nomor).toBe('OK-20261202-001');
    expect(o.pelanggan).toBe('Pak Budi (CV Maju)');
    expect(totalOrder(o)).toBe(3 * 40000 + 175000 + 12000);
    expect(o.baris).toHaveLength(3);
    expect(new Set(o.baris.map((b) => b.bid)).size).toBe(3); // id baris unik
  });

  it('baris yang sudah diambil dari stok tidak bisa dihapus atau dikurangi di bawah jumlah terambil', async () => {
    const { id, sp } = await orderStandar();
    const o = await ambilOrder(id);
    await ambilSparepart(id, o.baris[0].bid, 2);
    const jasaBaris = { bid: o.baris[1].bid, itemId: o.baris[1].itemId, qty: 1, harga: 150000 };
    await expect(simpanOrder({ pelanggan: 'X', baris: [jasaBaris] }, id)).rejects.toThrow('sudah diambil dari stok');
    await expect(simpanOrder({ pelanggan: 'X', baris: [{ bid: o.baris[0].bid, itemId: sp, qty: 1, harga: 35000 }, jasaBaris] }, id)).rejects.toThrow('di bawah yang sudah diambil');
    expect(await stok(sp)).toBe(8);
  });

  it('order selesai: hanya harga yang boleh diubah', async () => {
    const { id, sp } = await orderStandar();
    let o = await ambilOrder(id);
    await ambilSparepart(id, o.baris[0].bid, 2);
    await ubahStatusOrder(id, 'selesai', W);
    o = await ambilOrder(id);
    const [b1, b2] = o.baris;
    await expect(simpanOrder({ pelanggan: 'X', baris: [{ bid: b1.bid, itemId: sp, qty: 3, harga: 35000 }, { bid: b2.bid, itemId: b2.itemId, qty: 1, harga: 150000 }] }, id)).rejects.toThrow('hanya harga');
    await expect(simpanOrder({ pelanggan: 'X', baris: [{ bid: b1.bid, itemId: sp, qty: 2, harga: 35000 }, { bid: b2.bid, itemId: b2.itemId, qty: 1, harga: 150000 }, { itemId: sp, qty: 1, harga: 1000 }] }, id)).rejects.toThrow('tidak bisa ditambah');
    await expect(simpanOrder({ pelanggan: 'X', baris: [{ bid: b1.bid, itemId: sp, qty: 2, harga: 35000 }] }, id)).rejects.toThrow('tidak bisa dikurangi');
    await simpanOrder({ pelanggan: 'X', baris: [{ bid: b1.bid, itemId: sp, qty: 2, harga: 35000 }, { bid: b2.bid, itemId: b2.itemId, qty: 1, harga: 200000 }] }, id, W);
    expect(totalOrder(await ambilOrder(id))).toBe(270000);
  });

  it('total tidak boleh diturunkan di bawah uang yang sudah dibayar', async () => {
    const { id, js } = await orderStandar();
    await bayarOrder(id, { jumlah: 150000, metode: 'tunai' }, W);
    const o = await ambilOrder(id);
    await expect(
      simpanOrder({ pelanggan: 'X', baris: [{ bid: o.baris[0].bid, itemId: o.baris[0].itemId, qty: 1, harga: 1000 }, { bid: o.baris[1].bid, itemId: js, qty: 1, harga: 10000 }] }, id),
    ).rejects.toThrow('lebih kecil dari uang yang sudah dibayar');
  });
});

describe('DP & pembayaran', () => {
  it('DP saat membuat order dan beberapa kali bayar sampai lunas; status bayar dihitung dari pembayaran', async () => {
    const sp = await sparepart('A', 5, 100000);
    const id = await simpanOrder(
      { pelanggan: 'Pak Budi', baris: [{ itemId: sp, qty: 3, harga: 100000 }], dp: { jumlah: 100000, metode: 'transfer' } },
      undefined,
      W,
    );
    let o = await ambilOrder(id);
    expect(statusBayar(o)).toBe('dp');
    expect(o.pembayaran[0]).toMatchObject({ jumlah: 100000, metode: 'transfer', jenis: 'dp' });
    await bayarOrder(id, { jumlah: 50000, metode: 'tunai', diterima: 100000 }, W);
    o = await ambilOrder(id);
    expect(o.pembayaran[1]).toMatchObject({ jumlah: 50000, metode: 'tunai', diterima: 100000, kembalian: 50000, jenis: 'dp' });
    expect(dibayarOrder(o)).toBe(150000);
    expect(sisaOrder(o)).toBe(150000);
    await bayarOrder(id, { jumlah: 150000, metode: 'tunai' }, W);
    o = await ambilOrder(id);
    expect(o.pembayaran[2].jenis).toBe('pelunasan');
    expect(statusBayar(o)).toBe('lunas');
    expect(new Set(o.pembayaran.map((p) => p.pid)).size).toBe(3);
  });

  it('DP gagal saat membuat order (melebihi total): order tidak dibuat dan nomor tidak terpakai', async () => {
    const sp = await sparepart('A', 5, 10000);
    await expect(
      simpanOrder({ pelanggan: 'A', baris: [{ itemId: sp, qty: 1, harga: 10000 }], dp: { jumlah: 20000, metode: 'tunai' } }, undefined, W),
    ).rejects.toThrow('melebihi sisa tagihan');
    expect(await db.orders.count()).toBe(0);
    const id = await simpanOrder({ pelanggan: 'A', baris: [{ itemId: sp, qty: 1, harga: 10000 }] }, undefined, W);
    expect((await ambilOrder(id)).nomor).toBe('OK-20261202-001');
  });

  it('menolak: lebih dari sisa, lunas lagi, metode salah, uang diterima kurang, total 0, jumlah tidak valid', async () => {
    const { id } = await orderStandar();
    await expect(bayarOrder(id, { jumlah: 220001, metode: 'tunai' })).rejects.toThrow('melebihi sisa tagihan');
    await expect(bayarOrder(id, { jumlah: 1000, metode: 'bon' })).rejects.toThrow('tunai atau transfer');
    await expect(bayarOrder(id, { jumlah: 1000, metode: 'kredit' })).rejects.toThrow('tunai atau transfer');
    await expect(bayarOrder(id, { jumlah: 0, metode: 'tunai' })).rejects.toThrow('minimal Rp1');
    await expect(bayarOrder(id, { jumlah: 1000.5, metode: 'tunai' })).rejects.toThrow('angka bulat');
    await expect(bayarOrder(id, { jumlah: 50000, metode: 'tunai', diterima: 40000 })).rejects.toThrow('Uang diterima kurang');
    expect(dibayarOrder(await ambilOrder(id))).toBe(0);
    await bayarOrder(id, { jumlah: 220000, metode: 'transfer', diterima: 1 }, W); // diterima diabaikan untuk transfer
    expect((await ambilOrder(id)).pembayaran[0].diterima).toBeUndefined();
    await expect(bayarOrder(id, { jumlah: 1000, metode: 'tunai' })).rejects.toThrow('sudah lunas');

    const js = await jasa('Korter', 0);
    const nol = await simpanOrder({ pelanggan: 'B', baris: [{ itemId: js, qty: 1, harga: 0 }] }, undefined, W);
    await expect(bayarOrder(nol, { jumlah: 1000, metode: 'tunai' })).rejects.toThrow('Isi harga dulu');
  });

  it('pembayaran TIDAK mengubah stok sparepart', async () => {
    const { id, sp } = await orderStandar();
    await bayarOrder(id, { jumlah: 220000, metode: 'tunai' }, W);
    expect(await stok(sp)).toBe(10);
  });
});

describe('stok sparepart: berkurang hanya saat dipakai', () => {
  it('ambilSparepart mengurangi stok; jumlah tidak boleh melebihi order atau stok; tidak ada pengurangan ganda', async () => {
    const { id, sp, js } = await orderStandar();
    const o = await ambilOrder(id);
    const [bSp, bJs] = o.baris;
    await ambilSparepart(id, bSp.bid, 1);
    expect(await stok(sp)).toBe(9);
    await ambilSparepart(id, bSp.bid, 1);
    expect(await stok(sp)).toBe(8);
    await expect(ambilSparepart(id, bSp.bid, 1)).rejects.toThrow('Melebihi jumlah di order');
    expect(await stok(sp)).toBe(8);
    expect((await ambilOrder(id)).baris[0].terpakai).toBe(2);
    await expect(ambilSparepart(id, bJs.bid, 1)).rejects.toThrow('Jasa tidak punya stok');
    await expect(ambilSparepart(id, bSp.bid, 0)).rejects.toThrow('minimal 1');
    await expect(ambilSparepart(id, 999, 1)).rejects.toThrow('tidak ditemukan');
    expect(await stok(js)).toBe(0);
  });

  it('stok tidak cukup: ditolak dan stok serta order tidak berubah', async () => {
    const sp = await sparepart('Langka', 1, 5000);
    const id = await simpanOrder({ pelanggan: 'A', baris: [{ itemId: sp, qty: 3, harga: 5000 }] }, undefined, W);
    const o = await ambilOrder(id);
    await expect(ambilSparepart(id, o.baris[0].bid, 2)).rejects.toThrow('tidak cukup (sisa 1)');
    expect(await stok(sp)).toBe(1);
    expect((await ambilOrder(id)).baris[0].terpakai).toBe(0);
  });

  it('stok tidak berubah karena pindah status, bayar, atau pengubahan order; hanya karena ambilSparepart', async () => {
    const { id, sp } = await orderStandar();
    await bayarOrder(id, { jumlah: 50000, metode: 'tunai' }, W);
    await ubahStatusOrder(id, 'dikerjakan', W);
    await ubahStatusOrder(id, 'baru', W);
    expect(await stok(sp)).toBe(10);
  });

  it('kembalikanSparepart menambah stok sebanyak yang dikembalikan, tidak lebih dari yang terambil', async () => {
    const { id, sp } = await orderStandar();
    const b = (await ambilOrder(id)).baris[0];
    await ambilSparepart(id, b.bid, 2);
    await kembalikanSparepart(id, b.bid, 1);
    expect(await stok(sp)).toBe(9);
    expect((await ambilOrder(id)).baris[0].terpakai).toBe(1);
    await expect(kembalikanSparepart(id, b.bid, 2)).rejects.toThrow('1 sampai 1');
    await expect(kembalikanSparepart(id, b.bid, 0)).rejects.toThrow();
    expect(await stok(sp)).toBe(9);
  });

  it('tidak bisa ambil/kembalikan sparepart saat order Selesai (harus kembali ke Dikerjakan dulu)', async () => {
    const { id } = await orderStandar();
    const b = (await ambilOrder(id)).baris[0];
    await ambilSparepart(id, b.bid, 2);
    await ubahStatusOrder(id, 'selesai', W);
    await expect(kembalikanSparepart(id, b.bid, 1)).rejects.toThrow('Dikerjakan');
    await expect(ambilSparepart(id, b.bid, 1)).rejects.toThrow('Baru atau Dikerjakan');
  });
});

describe('status kerja', () => {
  it('Selesai butuh semua sparepart sudah diambil; Diambil butuh Selesai dan Lunas; ada riwayat status', async () => {
    const { id } = await orderStandar();
    const b = (await ambilOrder(id)).baris[0];
    await ubahStatusOrder(id, 'dikerjakan', W);
    await expect(ubahStatusOrder(id, 'selesai', W)).rejects.toThrow('belum diambil dari stok (0/2)');
    await ambilSparepart(id, b.bid, 2);
    await expect(ubahStatusOrder(id, 'diambil', W)).rejects.toThrow('Tandai selesai dulu');
    await ubahStatusOrder(id, 'selesai', W);
    await bayarOrder(id, { jumlah: 100000, metode: 'tunai' }, W);
    await expect(ubahStatusOrder(id, 'diambil', W)).rejects.toThrow('Belum lunas, sisa Rp120.000');
    await bayarOrder(id, { jumlah: 120000, metode: 'transfer' }, W);
    const o = await ubahStatusOrder(id, 'diambil', W);
    expect(o.status).toBe('diambil');
    expect(o.riwayatStatus.map((r) => r.status)).toEqual(['baru', 'dikerjakan', 'selesai', 'diambil']);
  });

  it('order yang sudah Diambil atau Batal tidak bisa diubah lagi (status, bayar, isi, batal)', async () => {
    const js = await jasa('Bubut', 100000);
    const id = await simpanOrder({ pelanggan: 'A', baris: [{ itemId: js, qty: 1, harga: 100000 }], dp: { jumlah: 100000, metode: 'tunai' } }, undefined, W);
    await ubahStatusOrder(id, 'selesai', W);
    await ubahStatusOrder(id, 'diambil', W);
    const b = (await ambilOrder(id)).baris[0];
    await expect(ubahStatusOrder(id, 'baru')).rejects.toThrow('tidak bisa diubah');
    await expect(bayarOrder(id, { jumlah: 1, metode: 'tunai' })).rejects.toThrow('sudah ditutup');
    await expect(simpanOrder({ pelanggan: 'A', baris: [{ bid: b.bid, itemId: js, qty: 1, harga: 1 }] }, id)).rejects.toThrow('tidak bisa diubah');
    await expect(batalkanOrder(id, {})).rejects.toThrow('tidak bisa dibatalkan');
  });

  it('status tidak dikenal ditolak', async () => {
    const { id } = await orderStandar();
    await expect(ubahStatusOrder(id, 'batal')).rejects.toThrow('Status tidak dikenal');
    await expect(ubahStatusOrder(id, 'asal')).rejects.toThrow('Status tidak dikenal');
  });
});

describe('batal order', () => {
  it('stok kembali HANYA sebanyak yang dipilih; wajib menentukan untuk tiap sparepart yang sudah diambil', async () => {
    const { id, sp } = await orderStandar();
    const b = (await ambilOrder(id)).baris[0];
    await ambilSparepart(id, b.bid, 2); // stok 8
    await expect(batalkanOrder(id, {})).rejects.toThrow('Tentukan berapa "Bearing 6204"');
    await expect(batalkanOrder(id, { kembali: { [b.bid]: 3 } })).rejects.toThrow('0 sampai 2');
    await expect(batalkanOrder(id, { kembali: { [b.bid]: 1.5 } })).rejects.toThrow('0 sampai 2');
    expect(await stok(sp)).toBe(8); // gagal = tidak ada yang berubah
    expect((await ambilOrder(id)).status).toBe('baru');

    const o = await batalkanOrder(id, { kembali: { [b.bid]: 1 }, alasan: 'Pelanggan batal' }, W);
    expect(o.status).toBe('batal');
    expect(o.baris[0].dikembalikan).toBe(1);
    expect(await stok(sp)).toBe(9); // 8 + 1 (satu lagi rusak/terpakai)
    await expect(batalkanOrder(id, { kembali: { [b.bid]: 1 } })).rejects.toThrow('tidak bisa dibatalkan'); // tidak bisa dua kali
    expect(await stok(sp)).toBe(9);
  });

  it('kembali 0 tidak menambah stok; sparepart yang belum diambil tidak perlu ditentukan', async () => {
    const { id, sp } = await orderStandar();
    await batalkanOrder(id, {}, W); // belum ada yang diambil: tidak perlu menentukan apa pun
    expect(await stok(sp)).toBe(10);

    const id2 = await simpanOrder({ pelanggan: 'B', baris: [{ itemId: sp, qty: 2, harga: 35000 }] }, undefined, W);
    const b = (await ambilOrder(id2)).baris[0];
    await ambilSparepart(id2, b.bid, 2);
    expect(await stok(sp)).toBe(8);
    await batalkanOrder(id2, { kembali: { [b.bid]: 0 } }, W); // barang sudah terpasang/terbuang: stok tetap
    expect(await stok(sp)).toBe(8);
    expect((await ambilOrder(id2)).baris[0].dikembalikan).toBe(0);
  });

  it('bila sudah ada pembayaran, wajib pilih dikembalikan/ditahan; dikembalikan mencatat refund sehingga neto 0', async () => {
    const { id } = await orderStandar();
    await bayarOrder(id, { jumlah: 100000, metode: 'transfer' }, W);
    await bayarOrder(id, { jumlah: 20000, metode: 'tunai' }, W);
    await expect(batalkanOrder(id, {})).rejects.toThrow('Sudah ada pembayaran Rp120.000');
    expect((await ambilOrder(id)).status).toBe('baru');

    const o = await batalkanOrder(id, { danaBatal: 'dikembalikan', metodeRefund: 'transfer' }, W);
    const refund = o.pembayaran.at(-1);
    expect(refund).toMatchObject({ jenis: 'refund', jumlah: -120000, metode: 'transfer' });
    expect(dibayarOrder(o)).toBe(0);
    expect(o.batal.danaBatal).toBe('dikembalikan');
  });

  it('dana ditahan: pembayaran tetap tercatat sebagai pemasukan', async () => {
    const { id } = await orderStandar();
    await bayarOrder(id, { jumlah: 50000, metode: 'tunai' }, W);
    const o = await batalkanOrder(id, { danaBatal: 'ditahan' }, W);
    expect(dibayarOrder(o)).toBe(50000);
    expect(o.pembayaran.some((p) => p.jenis === 'refund')).toBe(false);
  });

  it('tanpa pembayaran, danaBatal tidak diperlukan', async () => {
    const { id } = await orderStandar();
    await expect(batalkanOrder(id, {}, W)).resolves.toMatchObject({ status: 'batal' });
  });
});

describe('backup & CSV', () => {
  it('backup memuat order dan memulihkannya (termasuk urutan nomor order)', async () => {
    const { id } = await orderStandar();
    await bayarOrder(id, { jumlah: 50000, metode: 'tunai' }, W);
    const cadangan = JSON.parse(JSON.stringify(await eksporData()));
    expect(cadangan.versi).toBe(3);
    expect(cadangan.orders).toHaveLength(1);

    await db.delete();
    await db.open();
    const hasil = await imporData(cadangan);
    expect(hasil.orders).toBe(1);
    const o = await ambilOrder(id);
    expect(o.nomor).toBe('OK-20261202-001');
    expect(dibayarOrder(o)).toBe(50000);
    const sp = (await db.items.toArray()).find((i) => i.tipe === 'sparepart').id;
    const baru = await simpanOrder({ pelanggan: 'B', baris: [{ itemId: sp, qty: 1, harga: 1000 }] }, undefined, W);
    expect((await ambilOrder(baru)).nomor).toBe('OK-20261202-002');
  });

  it('backup lama (tanpa orders) tetap bisa dipulihkan; backup dengan orders rusak ditolak tanpa mengubah data', async () => {
    const { id } = await orderStandar();
    const lama = JSON.parse(JSON.stringify(await eksporData()));
    delete lama.orders;
    lama.versi = 1;
    await expect(imporData({ ...lama, orders: [{ nomor: 5 }] })).rejects.toThrow('rusak');
    expect(await db.orders.count()).toBe(1);
    expect(await ambilOrder(id)).toBeTruthy();
    const hasil = await imporData(lama);
    expect(hasil.orders).toBe(0);
    expect(await db.orders.count()).toBe(0);
  });

  it('CSV order: satu baris per item, status kerja & status bayar', async () => {
    const { id } = await orderStandar();
    await bayarOrder(id, { jumlah: 50000, metode: 'tunai' }, W);
    const csv = orderKeCsv([await ambilOrder(id)]);
    const baris = csv.replace('﻿', '').split('\r\n');
    expect(baris).toHaveLength(3);
    expect(baris[0]).toContain('Status Kerja');
    expect(baris[1]).toContain('OK-20261202-001');
    expect(baris[1]).toContain(';Baru;DP;'); // status kerja; status bayar
    expect(baris[1]).toContain(';220000;50000;170000'); // total order; dibayar; sisa
  });
});
