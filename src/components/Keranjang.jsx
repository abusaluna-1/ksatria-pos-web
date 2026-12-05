import { useState } from 'preact/hooks';
import Modal from './Modal.jsx';
import InputRupiah from './InputRupiah.jsx';
import { rupiah } from '../format.js';
import { buatTransaksi } from '../db.js';

function saranUang(total) {
  if (total <= 0) return [];
  const s = new Set([total]);
  for (const k of [5000, 10000, 50000, 100000]) s.add(Math.ceil(total / k) * k);
  return [...s].sort((a, b) => a - b).slice(0, 4);
}

/** Keranjang + pembayaran tunai. `peta` = barang terkini (id -> barang) supaya batas stok selalu akurat. */
export default function Keranjang({ cart, peta, ubah, hapus, onSelesai, onTutup }) {
  const [bayar, setBayar] = useState(0);
  const [pelanggan, setPelanggan] = useState('');
  const [catatan, setCatatan] = useState('');
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState('');

  const total = cart.reduce((s, b) => s + b.qty * b.harga, 0);
  const kembali = bayar - total;
  const tanpaHarga = cart.filter((b) => b.harga <= 0);

  const maks = (b) => {
    if (b.tipe !== 'sparepart') return Infinity;
    return peta.get(b.itemId)?.stok ?? 0;
  };
  const bermasalah = cart.filter((b) => {
    const it = peta.get(b.itemId);
    return !it || !it.aktif || b.qty > maks(b);
  });

  const bisaBayar = !proses && cart.length > 0 && tanpaHarga.length === 0 && bermasalah.length === 0 && bayar >= total;

  const setQty = (b, n) => {
    let q = Math.max(1, Math.floor(Number(n) || 1));
    const batas = maks(b);
    if (q > batas) q = Math.max(1, batas);
    ubah(b.itemId, { qty: q });
  };

  async function bayarSekarang() {
    setGalat('');
    setProses(true);
    try {
      const trx = await buatTransaksi({
        baris: cart.map((b) => ({ itemId: b.itemId, qty: b.qty, harga: b.harga })),
        bayar,
        pelanggan,
        catatan,
      });
      onSelesai(trx);
    } catch (e) {
      setGalat(e.message || 'Transaksi gagal disimpan. Coba lagi.');
      setProses(false);
    }
  }

  let alasan = '';
  if (tanpaHarga.length) alasan = `Isi harga dulu: ${tanpaHarga.map((b) => b.nama).join(', ')}`;
  else if (bermasalah.length) alasan = `Cek stok/barang: ${bermasalah.map((b) => b.nama).join(', ')}`;

  return (
    <Modal
      judul="Keranjang"
      onTutup={onTutup}
      aksi={
        <button class="btn btn-besar btn-penuh" disabled={!bisaBayar} onClick={bayarSekarang}>
          {proses ? 'Menyimpan…' : `Bayar ${rupiah(total)}`}
        </button>
      }
    >
      {cart.length === 0 && <p class="info">Keranjang kosong.</p>}

      {cart.map((b) => {
        const it = peta.get(b.itemId);
        const batas = maks(b);
        const berubah = b.hargaMaster > 0 && b.harga !== b.hargaMaster;
        return (
          <div class="baris-cart" key={b.itemId}>
            <div class="baris-cart-atas">
              <div>
                <div class="item-nama">{b.nama}</div>
                <div class="item-sub">
                  {b.tipe === 'jasa' ? 'Jasa' : `Sparepart · stok ${it ? it.stok : 0}`}
                </div>
              </div>
              <button class="ikon-btn ikon-bahaya" onClick={() => hapus(b.itemId)} aria-label={`Hapus ${b.nama}`}>
                🗑
              </button>
            </div>

            <div class="baris-cart-bawah">
              <div class="stepper">
                <button type="button" onClick={() => setQty(b, b.qty - 1)} aria-label="Kurangi" disabled={b.qty <= 1}>
                  −
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  value={b.qty}
                  onInput={(e) => setQty(b, e.currentTarget.value)}
                  aria-label="Jumlah"
                />
                <button type="button" onClick={() => setQty(b, b.qty + 1)} aria-label="Tambah" disabled={b.qty >= batas}>
                  +
                </button>
              </div>
              <div class="harga-cart">
                <InputRupiah
                  nilai={b.harga}
                  onUbah={(v) => ubah(b.itemId, { harga: v })}
                  aria-label={`Harga ${b.nama}`}
                  class={b.harga <= 0 ? 'salah' : ''}
                />
              </div>
            </div>

            <div class="baris-cart-info">
              {b.harga <= 0 && <span class="pil pil-tunda">Isi harga</span>}
              {berubah && b.harga > 0 && (
                <button class="tautan" onClick={() => ubah(b.itemId, { harga: b.hargaMaster })}>
                  Harga standar {rupiah(b.hargaMaster)} · kembalikan
                </button>
              )}
              {b.qty > batas && <span class="pil pil-bahaya">Stok tidak cukup</span>}
              <strong class="subtotal">{rupiah(b.qty * b.harga)}</strong>
            </div>
          </div>
        );
      })}

      {cart.length > 0 && (
        <>
          <div class="medan-dua">
            <label class="medan">
              <span>Nama pelanggan (opsional)</span>
              <input type="text" value={pelanggan} onInput={(e) => setPelanggan(e.currentTarget.value)} />
            </label>
            <label class="medan">
              <span>Catatan (opsional)</span>
              <input type="text" value={catatan} onInput={(e) => setCatatan(e.currentTarget.value)} />
            </label>
          </div>

          <div class="kartu kartu-bayar">
            <div class="baris-total">
              <span>Total</span>
              <strong>{rupiah(total)}</strong>
            </div>
            <label class="medan">
              <span>Uang diterima (tunai)</span>
              <InputRupiah nilai={bayar} onUbah={setBayar} aria-label="Uang diterima" />
            </label>
            <div class="chips">
              {saranUang(total).map((n) => (
                <button type="button" class="chip" key={n} onClick={() => setBayar(n)}>
                  {n === total ? 'Uang pas' : rupiah(n)}
                </button>
              ))}
            </div>
            {bayar > 0 && (
              <div class={`baris-total ${kembali >= 0 ? 'ok' : 'bahaya'}`}>
                <span>{kembali >= 0 ? 'Kembalian' : 'Kurang'}</span>
                <strong>{rupiah(Math.abs(kembali))}</strong>
              </div>
            )}
          </div>

          {alasan && <p class="peringatan tunda">{alasan}</p>}
          {galat && <p class="peringatan bahaya" role="alert">{galat}</p>}
        </>
      )}
    </Modal>
  );
}
