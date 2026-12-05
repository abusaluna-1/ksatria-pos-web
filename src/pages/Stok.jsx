import { useMemo, useState } from 'preact/hooks';
import { db, tambahStok } from '../db.js';
import { useLive } from '../hooks.js';
import { rupiah } from '../format.js';
import InputRupiah from '../components/InputRupiah.jsx';
import Modal from '../components/Modal.jsx';
import ItemForm from '../components/ItemForm.jsx';
import { Lencana } from './Kasir.jsx';

function StokMasuk({ item, onTutup, notif }) {
  const [jumlah, setJumlah] = useState(0);
  const [hargaBeli, setHargaBeli] = useState(item.hargaBeli || 0);
  const [galat, setGalat] = useState('');

  async function simpan(e) {
    e.preventDefault();
    setGalat('');
    try {
      const baru = await tambahStok(item.id, jumlah, hargaBeli !== item.hargaBeli ? hargaBeli : undefined);
      notif(`Stok "${item.nama}" sekarang ${baru}`);
      onTutup();
    } catch (err) {
      setGalat(err.message);
    }
  }

  return (
    <Modal
      judul="Stok masuk"
      onTutup={onTutup}
      aksi={
        <button class="btn btn-besar btn-penuh" form="form-stok" type="submit" disabled={jumlah < 1}>
          Tambah ke stok
        </button>
      }
    >
      <form id="form-stok" onSubmit={simpan}>
        <p>
          <strong>{item.nama}</strong>
          <br />
          <span class="info">Stok sekarang: {item.stok} {item.satuan}</span>
        </p>
        <label class="medan">
          <span>Jumlah masuk</span>
          <InputRupiah awalan="" nilai={jumlah} onUbah={setJumlah} autoFocus />
        </label>
        <label class="medan">
          <span>Harga beli per {item.satuan} (ubah bila berbeda)</span>
          <InputRupiah nilai={hargaBeli} onUbah={setHargaBeli} />
        </label>
        {galat && <p class="peringatan bahaya">{galat}</p>}
      </form>
    </Modal>
  );
}

export default function Stok({ p, notif }) {
  const semua = useLive(() => db.items.toArray(), [], []);
  const [cari, setCari] = useState('');
  const [filter, setFilter] = useState('semua');
  const [form, setForm] = useState(null); // null | 'baru' | item
  const [masuk, setMasuk] = useState(null);

  const urut = useMemo(() => [...semua].sort((a, b) => a.nama.localeCompare(b.nama, 'id')), [semua]);
  const menipis = (i) => i.tipe === 'sparepart' && i.stok <= Math.max(i.stokMin, 0) && (i.stokMin > 0 || i.stok <= 0);
  const jumlahMenipis = semua.filter(menipis).length;
  const kategoriSparepart = useMemo(
    () => [...new Set(semua.filter((i) => i.tipe === 'sparepart' && i.kategori).map((i) => i.kategori))].sort(),
    [semua],
  );

  const tampil = urut.filter((i) => {
    const q = cari.trim().toLowerCase();
    const cocok = !q || i.nama.toLowerCase().includes(q) || i.kategori.toLowerCase().includes(q) || i.barcode.toLowerCase().includes(q);
    if (!cocok) return false;
    if (filter === 'menipis') return menipis(i);
    return filter === 'semua' || i.tipe === filter;
  });

  return (
    <div>
      <input
        type="search"
        class="cari"
        placeholder="Cari barang"
        value={cari}
        onInput={(e) => setCari(e.currentTarget.value)}
        aria-label="Cari barang"
      />
      <div class="chips">
        {[
          ['semua', 'Semua'],
          ['sparepart', 'Sparepart'],
          ['jasa', 'Jasa'],
          ['menipis', `Stok menipis${jumlahMenipis ? ` (${jumlahMenipis})` : ''}`],
        ].map(([k, t]) => (
          <button key={k} class={`chip ${filter === k ? 'chip-aktif' : ''}`} onClick={() => setFilter(k)}>
            {t}
          </button>
        ))}
      </div>

      {semua.length === 0 && (
        <div class="kartu kosong">
          <p>
            <strong>Belum ada barang.</strong>
          </p>
          <p class="info">Tekan tombol + di kanan bawah untuk menambah jasa atau sparepart.</p>
        </div>
      )}
      {semua.length > 0 && tampil.length === 0 && <p class="info tengah">Tidak ada yang cocok.</p>}

      <div class="daftar">
        {tampil.map((it) => (
          <div class={`item ${it.aktif ? '' : 'item-mati'}`} key={it.id}>
            <button class="item-isi" onClick={() => setForm(it)}>
              <div class="item-utama">
                <div class="item-nama">{it.nama}</div>
                <div class="item-sub">
                  {it.tipe === 'jasa' ? 'Jasa' : 'Sparepart'}
                  {it.kategori ? ` · ${it.kategori}` : ''}
                  {!it.aktif ? ' · nonaktif' : ''}
                </div>
              </div>
              <div class="item-kanan">
                <div class="item-harga">{it.hargaJual > 0 ? rupiah(it.hargaJual) : '—'}</div>
                <Lencana item={it} />
              </div>
            </button>
            {it.tipe === 'sparepart' && (
              <button class="btn btn-kecil btn-garis" onClick={() => setMasuk(it)} aria-label={`Tambah stok ${it.nama}`}>
                + Stok
              </button>
            )}
          </div>
        ))}
      </div>

      <button class="fab" onClick={() => setForm('baru')} aria-label="Tambah barang">
        +
      </button>

      {form && (
        <ItemForm
          item={form === 'baru' ? null : form}
          p={p}
          kategoriSparepart={kategoriSparepart}
          notif={notif}
          onTutup={() => setForm(null)}
        />
      )}
      {masuk && <StokMasuk item={masuk} notif={notif} onTutup={() => setMasuk(null)} />}
    </div>
  );
}
