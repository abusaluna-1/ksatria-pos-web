import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  db,
  simpanItem,
  tambahStok,
  buatTransaksi,
  eksporData,
  imporData,
  getPengaturan,
  ubahPengaturan,
  DEFAULT_PENGATURAN,
} from '../src/db.js';
import { rupiah, angka, ribuan, transaksiKeCsv } from '../src/format.js';

const WAKTU = new Date(2026, 11, 2, 10, 0, 0);

async function buatSparepart(nama = 'Bearing 6204', stok = 10, hargaJual = 35000) {
  return simpanItem({ tipe: 'sparepart', nama, hargaBeli: 20000, hargaJual, stok, stokMin: 2 });
}
async function buatJasa(nama = 'Bubut poros', hargaJual = 150000) {
  return simpanItem({ tipe: 'jasa', nama, kategori: 'Bubut', hargaJual });
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('format', () => {
  it('rupiah memakai titik ribuan tanpa spasi', () => {
    expect(rupiah(150000)).toBe('Rp150.000');
    expect(rupiah(0)).toBe('Rp0');
    expect(rupiah(1234567)).toBe('Rp1.234.567');
  });
  it('angka & ribuan saling kebalikan', () => {
    expect(angka('Rp 150.000')).toBe(150000);
    expect(angka('')).toBe(0);
    expect(ribuan(150000)).toBe('150.000');
    expect(ribuan(0)).toBe('');
  });
});

describe('barang', () => {
  it('menolak nama kosong dan harga jual sparepart 0', async () => {
    await expect(simpanItem({ tipe: 'jasa', nama: '  ', hargaJual: 0 })).rejects.toThrow('Nama wajib');
    await expect(simpanItem({ tipe: 'sparepart', nama: 'Baut', hargaJual: 0 })).rejects.toThrow('Harga jual');
  });

  it('jasa boleh tanpa harga standar dan tidak punya stok', async () => {
    const id = await simpanItem({ tipe: 'jasa', nama: 'Korter blok', hargaJual: 0, stok: 99 });
    const it = await db.items.get(id);
    expect(it.hargaJual).toBe(0);
    expect(it.stok).toBe(0);
  });

  it('barcode ganda ditolak, tapi barang yang sama boleh disimpan ulang', async () => {
    const id = await simpanItem({ tipe: 'sparepart', nama: 'A', barcode: '899123', hargaJual: 1000, stok: 1 });
    await expect(simpanItem({ tipe: 'sparepart', nama: 'B', barcode: '899123', hargaJual: 1000, stok: 1 })).rejects.toThrow('Barcode sudah dipakai');
    await expect(simpanItem({ tipe: 'sparepart', nama: 'A2', barcode: '899123', hargaJual: 1000, stok: 1 }, id)).resolves.toBe(id);
  });

  it('mengubah barang tanpa mengirim stok tidak mereset stok', async () => {
    const id = await buatSparepart('Seal', 7);
    await simpanItem({ tipe: 'sparepart', nama: 'Seal oli', hargaJual: 40000 }, id);
    const it = await db.items.get(id);
    expect(it.nama).toBe('Seal oli');
    expect(it.stok).toBe(7);
  });

  it('tambahStok menambah, bukan menimpa', async () => {
    const id = await buatSparepart('Baut', 5);
    expect(await tambahStok(id, 10, 1500)).toBe(15);
    expect((await db.items.get(id)).hargaBeli).toBe(1500);
    await expect(tambahStok(id, 0)).rejects.toThrow();
    await expect(tambahStok(id, 1.5)).rejects.toThrow();
    const jasa = await buatJasa();
    await expect(tambahStok(jasa, 1)).rejects.toThrow('Jasa');
  });
});

describe('transaksi', () => {
  it('mengurangi stok sparepart, tidak menyentuh jasa, menghitung kembalian', async () => {
    const sp = await buatSparepart('Bearing', 10, 35000);
    const js = await buatJasa('Bubut', 150000);
    const trx = await buatTransaksi({
      baris: [
        { itemId: sp, qty: 2, harga: 35000 },
        { itemId: js, qty: 1, harga: 150000 },
      ],
      bayar: 250000,
      pelanggan: ' Pak Budi ',
      waktu: WAKTU,
    });
    expect(trx.total).toBe(220000);
    expect(trx.kembalian).toBe(30000);
    expect(trx.pelanggan).toBe('Pak Budi');
    expect((await db.items.get(sp)).stok).toBe(8);
    expect((await db.items.get(js)).stok).toBe(0);
    expect(await db.transaksi.count()).toBe(1);
  });

  it('harga per transaksi boleh beda dan tidak mengubah harga master', async () => {
    const js = await buatJasa('Bubut', 150000);
    const trx = await buatTransaksi({ baris: [{ itemId: js, qty: 1, harga: 120000 }], bayar: 120000, waktu: WAKTU });
    expect(trx.total).toBe(120000);
    expect((await db.items.get(js)).hargaJual).toBe(150000);
  });

  it('nomor berurutan per hari', async () => {
    const js = await buatJasa();
    const a = await buatTransaksi({ baris: [{ itemId: js, qty: 1, harga: 1000 }], bayar: 1000, waktu: WAKTU });
    const b = await buatTransaksi({ baris: [{ itemId: js, qty: 1, harga: 1000 }], bayar: 1000, waktu: WAKTU });
    const hariLain = await buatTransaksi({ baris: [{ itemId: js, qty: 1, harga: 1000 }], bayar: 1000, waktu: new Date(2026, 11, 3, 9, 0) });
    expect(a.nomor).toBe('KSP-20261202-001');
    expect(b.nomor).toBe('KSP-20261202-002');
    expect(hariLain.nomor).toBe('KSP-20261203-001');
  });

  it('stok tidak cukup: ditolak dan tidak ada yang berubah', async () => {
    const sp1 = await buatSparepart('A', 10);
    const sp2 = await buatSparepart('B', 1);
    await expect(
      buatTransaksi({
        baris: [
          { itemId: sp1, qty: 3, harga: 35000 },
          { itemId: sp2, qty: 2, harga: 35000 },
        ],
        bayar: 1000000,
        waktu: WAKTU,
      }),
    ).rejects.toThrow('Stok "B" tidak cukup');
    expect((await db.items.get(sp1)).stok).toBe(10); // baris pertama yang valid pun tidak boleh terpotong
    expect((await db.items.get(sp2)).stok).toBe(1);
    expect(await db.transaksi.count()).toBe(0);
  });

  it('item yang sama di dua baris dihitung total qty-nya', async () => {
    const sp = await buatSparepart('A', 5);
    await expect(
      buatTransaksi({
        baris: [
          { itemId: sp, qty: 3, harga: 1000 },
          { itemId: sp, qty: 3, harga: 1000 },
        ],
        bayar: 6000,
        waktu: WAKTU,
      }),
    ).rejects.toThrow('tidak cukup');
    expect((await db.items.get(sp)).stok).toBe(5);
  });

  it('uang bayar kurang: ditolak, stok utuh, nomor tidak terpakai', async () => {
    const sp = await buatSparepart('A', 5, 10000);
    await expect(buatTransaksi({ baris: [{ itemId: sp, qty: 2, harga: 10000 }], bayar: 15000, waktu: WAKTU })).rejects.toThrow('Uang bayar kurang');
    expect((await db.items.get(sp)).stok).toBe(5);
    const ok = await buatTransaksi({ baris: [{ itemId: sp, qty: 2, harga: 10000 }], bayar: 20000, waktu: WAKTU });
    expect(ok.nomor).toBe('KSP-20261202-001');
  });

  it('menolak keranjang kosong, qty/harga tidak valid, barang nonaktif atau terhapus', async () => {
    const sp = await buatSparepart('A', 5);
    await expect(buatTransaksi({ baris: [], bayar: 0 })).rejects.toThrow('kosong');
    await expect(buatTransaksi({ baris: [{ itemId: sp, qty: 0, harga: 1000 }], bayar: 1000 })).rejects.toThrow('Jumlah');
    await expect(buatTransaksi({ baris: [{ itemId: sp, qty: 1, harga: -5 }], bayar: 1000 })).rejects.toThrow('Harga');
    await db.items.update(sp, { aktif: false });
    await expect(buatTransaksi({ baris: [{ itemId: sp, qty: 1, harga: 1000 }], bayar: 1000 })).rejects.toThrow('nonaktif');
    await db.items.delete(sp);
    await expect(buatTransaksi({ baris: [{ itemId: sp, qty: 1, harga: 1000 }], bayar: 1000 })).rejects.toThrow('dihapus');
  });

  it('riwayat menyimpan salinan nama & harga walau barang diubah atau dihapus', async () => {
    const sp = await buatSparepart('Bearing', 5, 35000);
    const trx = await buatTransaksi({ baris: [{ itemId: sp, qty: 1, harga: 35000 }], bayar: 35000, waktu: WAKTU });
    await simpanItem({ tipe: 'sparepart', nama: 'Nama baru', hargaJual: 99000 }, sp);
    await db.items.delete(sp);
    const tersimpan = await db.transaksi.get(trx.id);
    expect(tersimpan.baris[0].nama).toBe('Bearing');
    expect(tersimpan.baris[0].harga).toBe(35000);
  });
});

describe('pengaturan, backup, pulihkan', () => {
  it('data toko kosong secara default', async () => {
    const p = await getPengaturan();
    expect(p.namaToko).toBe('');
    expect(p.alamat).toBe('');
    expect(p.kategoriJasa).toEqual(DEFAULT_PENGATURAN.kategoriJasa);
    await ubahPengaturan({ namaToko: 'Bubut Maju', kunciAsing: 'x' });
    expect((await getPengaturan()).namaToko).toBe('Bubut Maju');
    expect(await db.pengaturan.get('kunciAsing')).toBeUndefined();
  });

  it('backup lalu pulihkan mengembalikan semuanya, termasuk urutan nomor', async () => {
    const sp = await buatSparepart('Bearing', 10);
    await buatTransaksi({ baris: [{ itemId: sp, qty: 2, harga: 35000 }], bayar: 70000, waktu: WAKTU });
    await ubahPengaturan({ namaToko: 'Bubut Maju' });
    const cadangan = JSON.parse(JSON.stringify(await eksporData()));

    await db.delete();
    await db.open();
    expect(await db.items.count()).toBe(0);

    const hasil = await imporData(cadangan);
    expect(hasil).toEqual({ items: 1, transaksi: 1, orders: 0, pengeluaran: 0 });
    expect((await db.items.get(sp)).stok).toBe(8);
    expect((await getPengaturan()).namaToko).toBe('Bubut Maju');
    const lagi = await buatTransaksi({ baris: [{ itemId: sp, qty: 1, harga: 35000 }], bayar: 35000, waktu: WAKTU });
    expect(lagi.nomor).toBe('KSP-20261202-002');
  });

  it('file backup yang salah ditolak tanpa menghapus data yang ada', async () => {
    await buatSparepart('Bearing', 10);
    await expect(imporData({ foo: 1 })).rejects.toThrow('bukan backup');
    await expect(imporData({ aplikasi: 'ksatria-pos', items: [{ nama: 5 }], transaksi: [], pengaturan: [] })).rejects.toThrow('rusak');
    expect(await db.items.count()).toBe(1);
  });

  it('CSV riwayat berisi satu baris per item dengan pemisah titik koma', async () => {
    const sp = await buatSparepart('Bearing; "besar"', 10, 35000);
    const trx = await buatTransaksi({ baris: [{ itemId: sp, qty: 2, harga: 35000 }], bayar: 70000, waktu: WAKTU });
    const csv = transaksiKeCsv([trx]);
    const baris = csv.replace('﻿', '').split('\r\n');
    expect(baris).toHaveLength(2);
    expect(baris[1]).toContain('"Bearing; ""besar"""');
    expect(baris[1]).toContain('KSP-20261202-001');
  });
});
