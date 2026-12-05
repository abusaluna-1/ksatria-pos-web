import { useEffect, useState } from 'preact/hooks';
import { db, getPengaturan, ubahPengaturan, eksporData, imporData } from '../db.js';
import { kunciTanggal, tglSaja, transaksiKeCsv, orderKeCsv } from '../format.js';
import { unduh, bacaTeks } from '../berkas.js';
import AkunOnline from '../components/AkunOnline.jsx';
import PinModal from '../components/PinModal.jsx';

const HARI_MS = 24 * 60 * 60 * 1000;

export function perluBackup(p, jumlahTransaksi) {
  if (!jumlahTransaksi) return false;
  if (!p.backupTerakhir) return true;
  return Date.now() - new Date(p.backupTerakhir).getTime() > 7 * HARI_MS;
}

export default function Menu({ p, jumlahTransaksi, notif, pasang, pin, kunciSekarang, dataBerganti }) {
  const [modalPin, setModalPin] = useState(null); // null | 'pasang' | 'ubah' | 'matikan'
  const [f, setF] = useState(null);
  const [kategoriTeks, setKategoriTeks] = useState('');
  const [permanen, setPermanen] = useState(null);
  const [sibuk, setSibuk] = useState(false);

  useEffect(() => {
    getPengaturan().then((x) => {
      setF(x);
      setKategoriTeks(x.kategoriJasa.join(', '));
    });
    navigator.storage?.persisted?.().then(setPermanen);
  }, []);

  if (!f) return null;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  async function simpanToko(e) {
    e.preventDefault();
    const kategoriJasa = [...new Set(kategoriTeks.split(',').map((s) => s.trim()).filter(Boolean))];
    await ubahPengaturan({
      namaToko: f.namaToko.trim(),
      alamat: f.alamat.trim(),
      telepon: f.telepon.trim(),
      instagram: f.instagram.trim(),
      tiktok: f.tiktok.trim(),
      footerStruk: f.footerStruk.trim(),
      lebarKertas: f.lebarKertas === 80 ? 80 : 58,
      kategoriJasa: kategoriJasa.length ? kategoriJasa : f.kategoriJasa,
    });
    notif('Pengaturan disimpan');
  }

  async function buatFileBackup() {
    const data = await eksporData();
    const nama = `backup-ksatria-pos-${kunciTanggal()}.json`;
    return { nama, isi: JSON.stringify(data) };
  }

  async function unduhBackup() {
    setSibuk(true);
    try {
      const { nama, isi } = await buatFileBackup();
      unduh(nama, isi, 'application/json');
      await ubahPengaturan({ backupTerakhir: new Date().toISOString() });
      setF(await getPengaturan());
      notif('Backup diunduh. Simpan file-nya di tempat aman.');
    } finally {
      setSibuk(false);
    }
  }

  async function kirimBackup() {
    setSibuk(true);
    try {
      const { nama, isi } = await buatFileBackup();
      const berkas = new File([isi], nama, { type: 'application/json' });
      await navigator.share({ files: [berkas], title: 'Backup KSATRIA POS' });
      await ubahPengaturan({ backupTerakhir: new Date().toISOString() });
      setF(await getPengaturan());
      notif('Backup terkirim');
    } catch (e) {
      if (e?.name !== 'AbortError') notif('Gagal mengirim backup', 'bahaya');
    } finally {
      setSibuk(false);
    }
  }

  const bisaBagikan =
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [new File(['x'], 'x.json', { type: 'application/json' })] });

  async function pulihkan(e) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    let data;
    try {
      data = JSON.parse(await bacaTeks(file));
    } catch {
      notif('File tidak bisa dibaca sebagai backup', 'bahaya');
      return;
    }
    const jumlahBarang = Array.isArray(data?.items) ? data.items.length : '?';
    const jumlahTrx = Array.isArray(data?.transaksi) ? data.transaksi.length : '?';
    const jumlahOrder = Array.isArray(data?.orders) ? data.orders.length : 0;
    const ok = window.confirm(
      `Pulihkan dari "${file.name}"?\n\nIsi file: ${jumlahBarang} barang, ${jumlahTrx} transaksi, ${jumlahOrder} order kerja.\nSEMUA data di HP ini sekarang akan DIGANTI dengan isi file.`,
    );
    if (!ok) return;
    try {
      const hasil = await imporData(data);
      dataBerganti?.(); // id barang bisa berbeda dari data backup, jadi keranjang lama dikosongkan
      setF(await getPengaturan());
      notif(`Dipulihkan: ${hasil.items} barang, ${hasil.transaksi} transaksi, ${hasil.orders} order`);
    } catch (err) {
      notif(err.message, 'bahaya');
    }
  }

  async function ekspor() {
    const semua = await db.transaksi.orderBy('waktu').toArray();
    if (!semua.length) {
      notif('Belum ada transaksi untuk diekspor', 'bahaya');
      return;
    }
    unduh(`riwayat-ksatria-pos-${kunciTanggal()}.csv`, transaksiKeCsv(semua), 'text/csv');
  }

  async function eksporOrder() {
    const semua = await db.orders.orderBy('dibuat').toArray();
    if (!semua.length) {
      notif('Belum ada order untuk diekspor', 'bahaya');
      return;
    }
    unduh(`order-kerja-ksatria-pos-${kunciTanggal()}.csv`, orderKeCsv(semua), 'text/csv');
  }

  async function mintaPermanen() {
    const ok = await navigator.storage?.persist?.();
    setPermanen(!!ok);
    notif(ok ? 'Penyimpanan dikunci permanen' : 'Browser belum memberi izin penyimpanan permanen', ok ? 'ok' : 'bahaya');
  }

  const perlu = perluBackup(f, jumlahTransaksi);

  return (
    <div>
      {perlu && (
        <div class="peringatan tunda">
          <strong>Saatnya backup.</strong>{' '}
          {f.backupTerakhir ? `Backup terakhir ${tglSaja(f.backupTerakhir)}.` : 'Data belum pernah di-backup.'} Data tersimpan
          di HP ini saja; kalau HP hilang atau data browser terhapus, riwayat ikut hilang.
        </div>
      )}

      <AkunOnline notif={notif} dataBerganti={dataBerganti} />

      <section class="kartu">
        <h3>Backup data</h3>
        <p class="info">
          {f.backupTerakhir ? `Backup terakhir: ${tglSaja(f.backupTerakhir)}.` : 'Belum pernah backup.'} Simpan file-nya ke Google
          Drive atau kirim ke WhatsApp sendiri.
        </p>
        <div class="tombol-baris">
          {bisaBagikan && (
            <button class="btn" disabled={sibuk} onClick={kirimBackup}>
              Kirim backup
            </button>
          )}
          <button class={`btn ${bisaBagikan ? 'btn-garis' : ''}`} disabled={sibuk} onClick={unduhBackup}>
            Unduh file backup
          </button>
        </div>
        <label class="btn btn-garis btn-penuh berkas">
          Pulihkan dari file backup…
          <input type="file" accept=".json,application/json" onChange={pulihkan} />
        </label>
        <button class="btn btn-garis btn-penuh" onClick={ekspor}>
          Ekspor riwayat kasir ke CSV (Excel)
        </button>
        <button class="btn btn-garis btn-penuh" onClick={eksporOrder}>
          Ekspor order kerja ke CSV (Excel)
        </button>
      </section>

      <section class="kartu">
        <h3>Kunci aplikasi (PIN)</h3>
        {pin ? (
          <>
            <p class="info">
              PIN aktif ({pin.panjang} angka). Aplikasi terkunci saat dibuka dan setelah ditinggal lebih dari 1 menit.
            </p>
            <button class="btn btn-penuh" onClick={kunciSekarang}>
              Kunci sekarang
            </button>
            <div class="tombol-baris">
              <button class="btn btn-garis" onClick={() => setModalPin('ubah')}>
                Ubah PIN
              </button>
              <button class="btn btn-garis" onClick={() => setModalPin('matikan')}>
                Matikan PIN
              </button>
            </div>
          </>
        ) : (
          <>
            <p class="info">Belum ada PIN. Siapa pun yang memegang HP ini bisa membuka aplikasi.</p>
            <button class="btn btn-penuh" onClick={() => setModalPin('pasang')}>
              Pasang PIN
            </button>
          </>
        )}
        <p class="info kecil">
          PIN mengunci tampilan aplikasi, bukan mengenkripsi data. PIN tersimpan di HP ini saja dan tidak ikut file backup.
        </p>
      </section>

      <form class="kartu" onSubmit={simpanToko}>
        <h3>Data toko (tampil di struk)</h3>
        <label class="medan">
          <span>Nama toko / bengkel</span>
          <input type="text" value={f.namaToko} onInput={(e) => set('namaToko', e.currentTarget.value)} />
        </label>
        <label class="medan">
          <span>Alamat</span>
          <input type="text" value={f.alamat} onInput={(e) => set('alamat', e.currentTarget.value)} />
        </label>
        <label class="medan">
          <span>Telepon / WhatsApp</span>
          <input type="text" inputMode="tel" value={f.telepon} onInput={(e) => set('telepon', e.currentTarget.value)} />
        </label>
        <div class="medan-dua">
          <label class="medan">
            <span>Instagram</span>
            <input type="text" value={f.instagram} placeholder="@namabengkel" onInput={(e) => set('instagram', e.currentTarget.value)} />
          </label>
          <label class="medan">
            <span>TikTok</span>
            <input type="text" value={f.tiktok} placeholder="@namabengkel" onInput={(e) => set('tiktok', e.currentTarget.value)} />
          </label>
        </div>
        <label class="medan">
          <span>Ucapan terima kasih (bawah struk)</span>
          <input
            type="text"
            value={f.footerStruk}
            placeholder="Terima kasih"
            onInput={(e) => set('footerStruk', e.currentTarget.value)}
          />
        </label>
        <label class="medan">
          <span>Lebar kertas struk</span>
          <div class="segmen">
            {[58, 80].map((w) => (
              <button type="button" key={w} class={f.lebarKertas === w ? 'segmen-aktif' : ''} onClick={() => set('lebarKertas', w)}>
                {w} mm
              </button>
            ))}
          </div>
        </label>
        <label class="medan">
          <span>Kategori jasa (pisahkan dengan koma)</span>
          <input type="text" value={kategoriTeks} onInput={(e) => setKategoriTeks(e.currentTarget.value)} />
        </label>
        <button class="btn btn-penuh" type="submit">
          Simpan pengaturan
        </button>
      </form>

      <section class="kartu">
        <h3>Aplikasi</h3>
        {pasang && (
          <button class="btn btn-penuh" onClick={pasang}>
            Pasang di layar utama HP
          </button>
        )}
        <p class="info">
          Penyimpanan permanen:{' '}
          <strong>{permanen === null ? 'tidak diketahui' : permanen ? 'ya' : 'belum'}</strong>
          {permanen === false && (
            <>
              {' '}
              <button class="tautan" onClick={mintaPermanen}>
                Minta izin
              </button>
            </>
          )}
        </p>
        <p class="info kecil">KSATRIA POS v0.1 · dibuat untuk bengkel bubut, korter &amp; sparepart · Abu Satria</p>
      </section>

      {modalPin && <PinModal mode={modalPin} notif={notif} onTutup={() => setModalPin(null)} />}
    </div>
  );
}
