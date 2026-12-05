import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db, aturPin, cekPin, hapusPin, infoPin, simpanItem, eksporData, imporData } from '../src/db.js';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('kunci PIN', () => {
  it('tanpa PIN, semua boleh masuk', async () => {
    expect(await infoPin()).toBeNull();
    expect(await cekPin('apa saja')).toEqual({ ok: true });
  });

  it('hanya menerima PIN 4-6 angka', async () => {
    for (const salah of ['123', '1234567', 'abcd', '12 34', '', '12.4']) {
      await expect(aturPin(salah)).rejects.toThrow('4 sampai 6 angka');
    }
    await aturPin('1234');
    expect(await infoPin()).toEqual({ panjang: 4 });
    await aturPin('123456');
    expect(await infoPin()).toEqual({ panjang: 6 });
  });

  it('PIN benar lolos, PIN salah ditolak dengan sisa percobaan', async () => {
    await aturPin('4821');
    expect(await cekPin('4821')).toEqual({ ok: true });
    expect(await cekPin('0000')).toEqual({ ok: false, sisa: 4 });
    expect(await cekPin('1111')).toEqual({ ok: false, sisa: 3 });
    expect(await cekPin('4821')).toEqual({ ok: true }); // benar -> hitungan salah diulang dari nol
    expect(await cekPin('0000')).toEqual({ ok: false, sisa: 4 });
  });

  it('PIN tidak disimpan apa adanya dan garamnya acak', async () => {
    await aturPin('4821');
    const a = await db.keamanan.get('pin');
    expect(JSON.stringify(a)).not.toContain('4821');
    expect(a.pin).toBeUndefined();
    await aturPin('4821');
    const b = await db.keamanan.get('pin');
    expect(b.garam).not.toBe(a.garam);
    expect(b.hash).not.toBe(a.hash);
  });

  it('5 kali salah mengunci sementara, PIN benar pun ditolak sampai waktunya lewat', async () => {
    await aturPin('4821');
    const t0 = Date.now();
    let h;
    for (let i = 0; i < 5; i++) h = await cekPin('0000', t0);
    expect(h).toEqual({ ok: false, tunggu: 30 });
    expect(await cekPin('4821', t0 + 10_000)).toEqual({ ok: false, tunggu: 20 }); // masih terkunci
    expect(await cekPin('4821', t0 + 31_000)).toEqual({ ok: true }); // sudah lewat
    expect(await db.keamanan.get('percobaan')).toBeUndefined();
  });

  it('salah lagi setelah kunci pertama: tunggu berlipat dan maksimal 10 menit', async () => {
    await aturPin('4821');
    let t = Date.now();
    for (let i = 0; i < 5; i++) await cekPin('0000', t);
    t += 31_000;
    expect(await cekPin('0000', t)).toEqual({ ok: false, tunggu: 60 });
    t += 61_000;
    expect(await cekPin('0000', t)).toEqual({ ok: false, tunggu: 120 });
    // lonjakan besar tetap dibatasi
    await db.keamanan.put({ kunci: 'percobaan', gagal: 30, sampai: 0 });
    expect(await cekPin('0000', t + 1_000_000)).toEqual({ ok: false, tunggu: 600 });
  });

  it('hapusPin menghapus PIN dan catatan percobaan', async () => {
    await aturPin('4821');
    await cekPin('0000');
    await hapusPin();
    expect(await infoPin()).toBeNull();
    expect(await db.keamanan.get('percobaan')).toBeUndefined();
    expect(await cekPin('apa saja')).toEqual({ ok: true });
  });

  it('PIN tidak ikut backup dan tidak hilang saat memulihkan backup', async () => {
    await simpanItem({ tipe: 'sparepart', nama: 'Baut', hargaJual: 1000, stok: 5 });
    await aturPin('4821');
    const cadangan = JSON.parse(JSON.stringify(await eksporData()));
    expect(JSON.stringify(cadangan)).not.toContain('garam');
    expect(Object.keys(cadangan)).not.toContain('keamanan');

    // memulihkan backup lama tidak boleh melepas PIN
    await imporData(cadangan);
    expect(await infoPin()).toEqual({ panjang: 4 });
    expect(await cekPin('4821')).toEqual({ ok: true });
  });
});
