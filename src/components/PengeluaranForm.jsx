import { useState } from 'preact/hooks';
import Modal from './Modal.jsx';
import InputRupiah from './InputRupiah.jsx';
import { catatPengeluaran, KATEGORI_KELUAR } from '../db.js';
import { rupiah } from '../format.js';

/** Catat uang keluar (beli material, listrik, makan, dll). Tidak mengubah stok barang. */
export default function PengeluaranForm({ onTutup, notif }) {
  const [jumlah, setJumlah] = useState(0);
  const [kategori, setKategori] = useState(KATEGORI_KELUAR[0]);
  const [metode, setMetode] = useState('tunai');
  const [catatan, setCatatan] = useState('');
  const [galat, setGalat] = useState('');
  const [proses, setProses] = useState(false);

  async function simpan(e) {
    e.preventDefault();
    setGalat('');
    setProses(true);
    try {
      await catatPengeluaran({ jumlah, kategori, metode, catatan });
      notif(`Pengeluaran ${rupiah(jumlah)} dicatat`);
      onTutup();
    } catch (err) {
      setGalat(err.message);
      setProses(false);
    }
  }

  return (
    <Modal
      judul="Catat pengeluaran"
      onTutup={onTutup}
      aksi={
        <button class="btn btn-besar btn-penuh" form="form-keluar" type="submit" disabled={proses || jumlah < 1}>
          {jumlah > 0 ? `Simpan ${rupiah(jumlah)}` : 'Simpan'}
        </button>
      }
    >
      <form id="form-keluar" onSubmit={simpan}>
        <label class="medan">
          <span>Jumlah</span>
          <InputRupiah nilai={jumlah} onUbah={setJumlah} aria-label="Jumlah pengeluaran" />
        </label>
        <div class="medan">
          <span>Untuk apa</span>
          <div class="chips">
            {KATEGORI_KELUAR.map((k) => (
              <button type="button" key={k} class={`chip ${kategori === k ? 'chip-aktif' : ''}`} onClick={() => setKategori(k)}>
                {k}
              </button>
            ))}
          </div>
        </div>
        <div class="segmen" role="group" aria-label="Metode pengeluaran">
          {[
            ['tunai', 'Tunai (dari laci)'],
            ['transfer', 'Transfer'],
          ].map(([k, t]) => (
            <button type="button" key={k} class={metode === k ? 'segmen-aktif' : ''} onClick={() => setMetode(k)}>
              {t}
            </button>
          ))}
        </div>
        <label class="medan">
          <span>Catatan (opsional)</span>
          <input type="text" value={catatan} placeholder="mis. besi as S45 1 batang" onInput={(e) => setCatatan(e.currentTarget.value)} />
        </label>
        <p class="info kecil">Ini hanya mencatat uang keluar. Kalau membeli sparepart untuk dijual, tambahkan stoknya di tab Stok (tombol + Stok).</p>
        {galat && <p class="peringatan bahaya" role="alert">{galat}</p>}
      </form>
    </Modal>
  );
}
