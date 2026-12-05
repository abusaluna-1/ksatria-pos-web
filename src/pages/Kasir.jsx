import { useMemo, useState } from 'preact/hooks';
import { db } from '../db.js';
import { useLive } from '../hooks.js';
import { rupiah } from '../format.js';
import Scanner, { bisaScan } from '../components/Scanner.jsx';
import Keranjang from '../components/Keranjang.jsx';

export function Lencana({ item }) {
  if (item.tipe !== 'sparepart') return null;
  if (item.stok <= 0) return <span class="pil pil-bahaya">Habis</span>;
  if (item.stokMin > 0 && item.stok <= item.stokMin) return <span class="pil pil-tunda">Sisa {item.stok}</span>;
  return <span class="pil pil-abu">Stok {item.stok}</span>;
}

export default function Kasir({ cart, tambah, ubah, hapus, onSelesai, notif, keStok }) {
  const semua = useLive(() => db.items.toArray(), [], []);
  const [cari, setCari] = useState('');
  const [jenis, setJenis] = useState('semua');
  const [scan, setScan] = useState(false);
  const [bukaCart, setBukaCart] = useState(false);

  const aktif = useMemo(
    () => semua.filter((i) => i.aktif).sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
    [semua],
  );
  const peta = useMemo(() => new Map(semua.map((i) => [i.id, i])), [semua]);

  const tampil = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return aktif.filter(
      (i) =>
        (jenis === 'semua' || i.tipe === jenis) &&
        (!q || i.nama.toLowerCase().includes(q) || i.kategori.toLowerCase().includes(q) || i.barcode.toLowerCase().includes(q)),
    );
  }, [aktif, cari, jenis]);

  const jumlahCart = (id) => cart.find((b) => b.itemId === id)?.qty || 0;
  const totalCart = cart.reduce((s, b) => s + b.qty * b.harga, 0);
  const itemCart = cart.reduce((s, b) => s + b.qty, 0);

  const cocokBarcode = (kode) => aktif.find((i) => i.barcode && i.barcode === kode.trim());

  const hasilScan = (kode) => {
    setScan(false);
    const it = cocokBarcode(kode);
    if (it) tambah(it);
    else notif(`Barcode ${kode} belum terdaftar`, 'bahaya');
  };

  const enterCari = (e) => {
    if (e.key !== 'Enter') return;
    const it = cocokBarcode(cari);
    if (it) {
      e.preventDefault();
      tambah(it);
      setCari('');
    }
  };

  return (
    <div>
      <div class="baris-form">
        <input
          type="search"
          class="cari"
          placeholder="Cari nama, kategori, atau barcode"
          value={cari}
          onInput={(e) => setCari(e.currentTarget.value)}
          onKeyDown={enterCari}
          aria-label="Cari barang"
        />
        <button class="btn btn-garis" onClick={() => setScan(true)} aria-label="Scan barcode" title={bisaScan() ? 'Scan barcode' : 'Ketik barcode'}>
          ▥ Scan
        </button>
      </div>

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

      {semua.length === 0 && (
        <div class="kartu kosong">
          <p>
            <strong>Belum ada barang.</strong>
          </p>
          <p class="info">Daftarkan dulu jasa (bubut, korter, dll.) dan sparepart yang dijual.</p>
          <button class="btn" onClick={keStok}>
            Tambah di tab Stok
          </button>
        </div>
      )}
      {semua.length > 0 && tampil.length === 0 && <p class="info tengah">Tidak ada yang cocok.</p>}

      <div class="daftar">
        {tampil.map((it) => {
          const habis = it.tipe === 'sparepart' && it.stok <= 0;
          const jml = jumlahCart(it.id);
          return (
            <button key={it.id} class="item item-tombol" disabled={habis} onClick={() => tambah(it)}>
              <div class="item-utama">
                <div class="item-nama">{it.nama}</div>
                <div class="item-sub">
                  {it.tipe === 'jasa' ? 'Jasa' : 'Sparepart'}
                  {it.kategori ? ` · ${it.kategori}` : ''}
                </div>
              </div>
              <div class="item-kanan">
                <div class={`item-harga ${it.hargaJual <= 0 ? 'tunda' : ''}`}>
                  {it.hargaJual > 0 ? rupiah(it.hargaJual) : 'Isi harga'}
                </div>
                <Lencana item={it} />
              </div>
              {jml > 0 && <span class="item-jml">{jml}</span>}
            </button>
          );
        })}
      </div>

      {cart.length > 0 && (
        <button class="bar-keranjang" onClick={() => setBukaCart(true)}>
          <span>🛒 {itemCart} item</span>
          <strong>{rupiah(totalCart)}</strong>
          <span>Lihat ›</span>
        </button>
      )}

      {bukaCart && (
        <Keranjang
          cart={cart}
          peta={peta}
          ubah={ubah}
          hapus={hapus}
          onTutup={() => setBukaCart(false)}
          onSelesai={(trx) => {
            setBukaCart(false);
            onSelesai(trx);
          }}
        />
      )}
      {scan && <Scanner onHasil={hasilScan} onTutup={() => setScan(false)} />}
    </div>
  );
}
