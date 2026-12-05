import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  db, simpanItem, simpanOrder, bayarOrder, ambilSparepart, ubahStatusOrder, batalkanOrder, buatTransaksi,
  catatPengeluaran, hapusPengeluaran, eksporData, imporData,
} from '../src/db.js';
import { hitungKas, hitungLaba } from '../src/laporan.js';
import { nomorWa, teksStruk, teksNota, linkWa } from '../src/format.js';

const W = new Date(2026, 11, 3, 10, 0, 0);
const P = { namaToko: 'Bubut Maju', alamat: 'Jl. A', telepon: '0812', footerStruk: 'Terima kasih ya' };
beforeEach(async () => {
  await db.delete();
  await db.open();
});
const data = async () => ({
  transaksi: await db.transaksi.toArray(),
  orders: await db.orders.toArray(),
  pengeluaran: await db.pengeluaran.toArray(),
});

describe('pengeluaran', () => {
  it('mencatat, menolak jumlah/metode tidak sah, menghapus', async () => {
    const id = await catatPengeluaran({ jumlah: 50000, kategori: 'Listrik & air', metode: 'tunai' }, W);
    expect((await db.pengeluaran.get(id)).jumlah).toBe(50000);
    await expect(catatPengeluaran({ jumlah: 0, metode: 'tunai' })).rejects.toThrow();
    await expect(catatPengeluaran({ jumlah: 1.5, metode: 'tunai' })).rejects.toThrow();
    await expect(catatPengeluaran({ jumlah: 100, metode: 'kartu' })).rejects.toThrow();
    await hapusPengeluaran(id);
    expect(await db.pengeluaran.count()).toBe(0);
  });
  it('ikut backup dan pulih; backup lama tanpa pengeluaran tetap bisa', async () => {
    await catatPengeluaran({ jumlah: 25000, metode: 'transfer' }, W);
    const b = await eksporData();
    expect(b.pengeluaran).toHaveLength(1);
    await db.pengeluaran.clear();
    await imporData(b);
    expect(await db.pengeluaran.count()).toBe(1);
    const lama = { ...b };
    delete lama.pengeluaran;
    await imporData(lama);
    expect(await db.pengeluaran.count()).toBe(0);
    await expect(imporData({ ...b, pengeluaran: [{ waktu: 'x', jumlah: -5 }] })).rejects.toThrow();
  });
});

describe('laporan kas dan laba', () => {
  it('kasir + order (tunai/transfer) + pengeluaran', async () => {
    const sp = await simpanItem({ tipe: 'sparepart', nama: 'Bearing', hargaBeli: 20000, hargaJual: 35000, stok: 10 });
    const js = await simpanItem({ tipe: 'jasa', nama: 'Bubut', kategori: 'Bubut', hargaJual: 150000 });
    // kasir: 2 bearing = 70.000, modal 40.000
    await buatTransaksi({ baris: [{ itemId: sp, qty: 2, harga: 35000 }], bayar: 100000, waktu: W });
    // order 220.000: DP 100.000 tunai, pelunasan 120.000 transfer
    const id = await simpanOrder({ pelanggan: 'Budi', baris: [{ itemId: js, qty: 1, harga: 150000 }, { itemId: sp, qty: 2, harga: 35000 }], dp: { jumlah: 100000, metode: 'tunai' } }, undefined, W);
    const bid = (await db.orders.get(id)).baris.find((b) => b.tipe === 'sparepart').bid;
    await ambilSparepart(id, bid, 2);
    await bayarOrder(id, { jumlah: 120000, metode: 'transfer' }, W);
    await catatPengeluaran({ jumlah: 30000, kategori: 'Bahan/material', metode: 'tunai' }, W);

    let d = await data();
    // belum diserahkan: belum masuk laba
    expect(hitungLaba(d, null).penjualan).toBe(70000);
    await ubahStatusOrder(id, 'selesai', W);
    await ubahStatusOrder(id, 'diambil', W);
    d = await data();
    const laba = hitungLaba(d, null);
    expect(laba.penjualan).toBe(70000 + 220000);
    expect(laba.modal).toBe(40000 + 40000);
    expect(laba.labaKotor).toBe(290000 - 80000);
    expect(laba.pengeluaran).toBe(30000);
    expect(laba.labaBersih).toBe(210000 - 30000);
    expect(laba.jumlahOrderDihitung).toBe(1);

    const kas = hitungKas(d, null);
    expect(kas.kasir).toBe(70000);
    expect(kas.masukTunai).toBe(70000 + 100000);
    expect(kas.masukTransfer).toBe(120000);
    expect(kas.keluarTunai).toBe(30000);
    expect(kas.kasTunaiBersih).toBe(170000 - 30000);
  });

  it('rentang tanggal memisahkan data; order batal ditahan dihitung, dikembalikan tidak', async () => {
    const sp = await simpanItem({ tipe: 'sparepart', nama: 'Seal', hargaBeli: 10000, hargaJual: 25000, stok: 10 });
    const buat = (n) => simpanOrder({ pelanggan: n, baris: [{ itemId: sp, qty: 2, harga: 25000 }], dp: { jumlah: 20000, metode: 'tunai' } }, undefined, W);
    const a = await buat('A');
    const b = await buat('B');
    for (const id of [a, b]) await ambilSparepart(id, 1, 2);
    await batalkanOrder(a, { kembali: { 1: 0 }, danaBatal: 'ditahan' }, W); // 2 seal tidak kembali
    await batalkanOrder(b, { kembali: { 1: 2 }, danaBatal: 'dikembalikan', metodeRefund: 'tunai' }, W);
    const d = await data();
    const laba = hitungLaba(d, null);
    expect(laba.penjualan).toBe(20000); // hanya yang ditahan
    expect(laba.modal).toBe(20000); // 2 x 10.000 tidak kembali
    expect(hitungKas(d, null).masukTunai).toBe(20000 + 20000 - 20000); // dua DP, satu dikembalikan
    expect(hitungLaba(d, new Date(2026, 11, 4)).penjualan).toBe(0); // rentang setelah tanggal itu
  });
});

describe('teks WhatsApp', () => {
  it('normalisasi nomor', () => {
    expect(nomorWa('0812-3456-7890')).toBe('6281234567890');
    expect(nomorWa('+62 812 3456 7890')).toBe('6281234567890');
    expect(nomorWa('812345678901')).toBe('62812345678901');
    expect(nomorWa('123')).toBe('');
    expect(nomorWa('')).toBe('');
  });
  it('teks struk dan nota memuat total, sisa, dan footer; tanpa baris kosong ganda dari bidang kosong', async () => {
    const js = await simpanItem({ tipe: 'jasa', nama: 'Bubut', kategori: 'Bubut', hargaJual: 150000 });
    const id = await simpanOrder({ pelanggan: 'Budi', baris: [{ itemId: js, qty: 1, harga: 150000 }], dp: { jumlah: 50000, metode: 'transfer' } }, undefined, W);
    const t = teksNota(await db.orders.get(id), P);
    expect(t).toContain('Nota Order Kerja OK-');
    expect(t).toContain('*TOTAL Rp150.000*');
    expect(t).toContain('DP (transfer');
    expect(t).toContain('*Sisa Rp100.000*');
    expect(t).toContain('Terima kasih ya');
    expect(t).not.toContain('Pekerjaan:');
    expect(t).not.toMatch(/\n\n\n/);
    const trx = await buatTransaksi({ baris: [{ itemId: js, qty: 1, harga: 150000 }], bayar: 200000, waktu: W });
    const s = teksStruk(trx, { ...P, namaToko: '' });
    expect(s).toContain('Kembali Rp50.000');
    expect(s.startsWith('Jl. A')).toBe(true);
    expect(linkWa('Halo & salam', '0812-3456-7890')).toBe('https://wa.me/6281234567890?text=Halo%20%26%20salam');
    expect(linkWa('x', '')).toBe('https://wa.me/?text=x');
  });
});
