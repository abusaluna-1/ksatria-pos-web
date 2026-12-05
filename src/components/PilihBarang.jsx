import { useMemo, useState } from 'preact/hooks';
import Modal from './Modal.jsx';
import { db } from '../db.js';
import { useLive } from '../hooks.js';
import { rupiah } from '../format.js';

/** Pilih jasa/sparepart untuk dimasukkan ke order. Tetap terbuka supaya bisa menambah beberapa sekaligus. */
export default function PilihBarang({ onPilih, onTutup }) {
  const semua = useLive(() => db.items.toArray(), [], []);
  const [cari, setCari] = useState('');
  const [jenis, setJenis] = useState('semua');
  const [terakhir, setTerakhir] = useState('');

  const daftar = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return semua
      .filter(
        (i) =>
          i.aktif &&
          (jenis === 'semua' || i.tipe === jenis) &&
          (!q || i.nama.toLowerCase().includes(q) || i.kategori.toLowerCase().includes(q) || i.barcode.toLowerCase().includes(q)),
      )
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  }, [semua, cari, jenis]);

  return (
    <Modal
      judul="Tambah ke order"
      onTutup={onTutup}
      aksi={
        <button class="btn btn-besar btn-penuh" onClick={onTutup}>
          Selesai
        </button>
      }
    >
      <input type="search" class="cari" placeholder="Cari nama, kategori, atau barcode" value={cari} onInput={(e) => setCari(e.currentTarget.value)} aria-label="Cari barang" />
      <div class="chips">
        {[
          ['semua', 'Semua'],
          ['jasa', 'Jasa'],
          ['sparepart', 'Sparepart'],
        ].map(([k, t]) => (
          <button key={k} class={`chip ${jenis === k ? 'chip-aktif' : ''}`} onClick={() => setJenis(k)}>
            {t}
          </button>
        ))}
      </div>
      {terakhir && <p class="info" role="status">✓ {terakhir} ditambahkan</p>}
      {semua.length === 0 && <p class="info tengah">Belum ada barang. Tambahkan dulu di tab Stok.</p>}
      {semua.length > 0 && daftar.length === 0 && <p class="info tengah">Tidak ada yang cocok.</p>}
      <div class="daftar">
        {daftar.map((it) => (
          <button
            key={it.id}
            class="item item-tombol"
            onClick={() => {
              onPilih(it);
              setTerakhir(it.nama);
            }}
          >
            <div class="item-utama">
              <div class="item-nama">{it.nama}</div>
              <div class="item-sub">
                {it.tipe === 'jasa' ? 'Jasa' : 'Sparepart'}
                {it.kategori ? ` · ${it.kategori}` : ''}
              </div>
            </div>
            <div class="item-kanan">
              <div class="item-harga">{it.hargaJual > 0 ? rupiah(it.hargaJual) : 'Isi harga'}</div>
              {it.tipe === 'sparepart' && <span class="pil pil-abu">Stok {it.stok}</span>}
            </div>
          </button>
        ))}
      </div>
    </Modal>
  );
}
