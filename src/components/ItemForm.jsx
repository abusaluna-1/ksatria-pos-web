import { useState } from 'preact/hooks';
import Modal from './Modal.jsx';
import InputRupiah from './InputRupiah.jsx';
import Scanner from './Scanner.jsx';
import { simpanItem, hapusItem } from '../db.js';

const KOSONG = {
  tipe: 'sparepart',
  nama: '',
  kategori: '',
  barcode: '',
  satuan: '',
  hargaBeli: 0,
  hargaJual: 0,
  stok: 0,
  stokMin: 0,
  aktif: true,
  catatan: '',
};

export default function ItemForm({ item, p, kategoriSparepart, onTutup, notif }) {
  const [f, setF] = useState(() => (item ? { ...item } : { ...KOSONG }));
  const [scan, setScan] = useState(false);
  const [galat, setGalat] = useState('');
  const [proses, setProses] = useState(false);
  const edit = !!item;
  const jasa = f.tipe === 'jasa';
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const kategori = jasa ? p.kategoriJasa : kategoriSparepart;

  async function simpan(e) {
    e.preventDefault();
    setGalat('');
    setProses(true);
    try {
      await simpanItem(f, item?.id);
      notif(edit ? 'Perubahan disimpan' : `"${f.nama.trim()}" ditambahkan`);
      onTutup();
    } catch (err) {
      setGalat(err.message || 'Gagal menyimpan');
      setProses(false);
    }
  }

  async function hapus() {
    if (!window.confirm(`Hapus "${item.nama}"? Riwayat transaksi lama tetap tersimpan.`)) return;
    await hapusItem(item.id);
    notif('Barang dihapus');
    onTutup();
  }

  return (
    <Modal
      judul={edit ? 'Ubah barang' : 'Tambah barang'}
      onTutup={onTutup}
      aksi={
        <button class="btn btn-besar btn-penuh" form="form-barang" type="submit" disabled={proses}>
          {proses ? 'Menyimpan…' : 'Simpan'}
        </button>
      }
    >
      <form id="form-barang" onSubmit={simpan}>
        <div class="segmen" role="group" aria-label="Jenis">
          {[
            ['sparepart', 'Sparepart'],
            ['jasa', 'Jasa'],
          ].map(([k, t]) => (
            <button
              type="button"
              key={k}
              class={f.tipe === k ? 'segmen-aktif' : ''}
              disabled={edit}
              onClick={() => set('tipe', k)}
            >
              {t}
            </button>
          ))}
        </div>

        <label class="medan">
          <span>Nama</span>
          <input
            type="text"
            value={f.nama}
            required
            placeholder={jasa ? 'mis. Bubut poros' : 'mis. Bearing 6204'}
            onInput={(e) => set('nama', e.currentTarget.value)}
          />
        </label>

        <div class="medan-dua">
          <label class="medan">
            <span>Kategori</span>
            <input
              type="text"
              list="daftar-kategori"
              value={f.kategori}
              onInput={(e) => set('kategori', e.currentTarget.value)}
            />
            <datalist id="daftar-kategori">
              {kategori.map((k) => (
                <option value={k} key={k} />
              ))}
            </datalist>
          </label>
          <label class="medan">
            <span>Satuan</span>
            <input
              type="text"
              list="daftar-satuan"
              value={f.satuan}
              placeholder={jasa ? 'kali' : 'pcs'}
              onInput={(e) => set('satuan', e.currentTarget.value)}
            />
            <datalist id="daftar-satuan">
              {['pcs', 'buah', 'set', 'meter', 'kg', 'liter', 'kali', 'jam'].map((s) => (
                <option value={s} key={s} />
              ))}
            </datalist>
          </label>
        </div>

        <label class="medan">
          <span>Barcode (opsional)</span>
          <div class="baris-form">
            <input
              type="text"
              inputMode="numeric"
              value={f.barcode}
              onInput={(e) => set('barcode', e.currentTarget.value)}
            />
            <button type="button" class="btn btn-garis" onClick={() => setScan(true)}>
              ▥ Scan
            </button>
          </div>
        </label>

        {jasa ? (
          <label class="medan">
            <span>Harga standar (boleh kosong, bisa diisi saat transaksi)</span>
            <InputRupiah nilai={f.hargaJual} onUbah={(v) => set('hargaJual', v)} />
          </label>
        ) : (
          <>
            <div class="medan-dua">
              <label class="medan">
                <span>Harga beli</span>
                <InputRupiah nilai={f.hargaBeli} onUbah={(v) => set('hargaBeli', v)} />
              </label>
              <label class="medan">
                <span>Harga jual</span>
                <InputRupiah nilai={f.hargaJual} onUbah={(v) => set('hargaJual', v)} />
              </label>
            </div>
            <div class="medan-dua">
              <label class="medan">
                <span>{edit ? 'Stok saat ini' : 'Stok awal'}</span>
                <InputRupiah awalan="" nilai={f.stok} onUbah={(v) => set('stok', v)} />
              </label>
              <label class="medan">
                <span>Stok minimum (pengingat)</span>
                <InputRupiah awalan="" nilai={f.stokMin} onUbah={(v) => set('stokMin', v)} />
              </label>
            </div>
            {edit && <p class="info kecil">Untuk menambah barang masuk, pakai tombol “+ Stok” di daftar.</p>}
          </>
        )}

        <label class="medan">
          <span>Catatan (opsional)</span>
          <input type="text" value={f.catatan} onInput={(e) => set('catatan', e.currentTarget.value)} />
        </label>

        <label class="sakelar">
          <input type="checkbox" checked={f.aktif} onChange={(e) => set('aktif', e.currentTarget.checked)} />
          <span>Aktif (tampil di kasir)</span>
        </label>

        {galat && (
          <p class="peringatan bahaya" role="alert">
            {galat}
          </p>
        )}

        {edit && (
          <button type="button" class="btn btn-bahaya btn-penuh" onClick={hapus}>
            Hapus barang
          </button>
        )}
      </form>

      {scan && (
        <Scanner
          onHasil={(kode) => {
            set('barcode', kode);
            setScan(false);
          }}
          onTutup={() => setScan(false)}
        />
      )}
    </Modal>
  );
}
