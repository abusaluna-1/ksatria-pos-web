import { useMemo, useState } from 'preact/hooks';
import Modal from './Modal.jsx';
import InputRupiah from './InputRupiah.jsx';
import PilihBarang from './PilihBarang.jsx';
import { db, simpanOrder } from '../db.js';
import { useLive } from '../hooks.js';
import { rupiah } from '../format.js';

let kunciBaru = 0;

/**
 * Buat order baru (order = null, boleh sekalian DP) atau ubah order yang ada.
 * Status "Selesai": hanya harga yang boleh diubah (aturan ada di db.js, form ini hanya mengikuti).
 */
export default function OrderForm({ order, onTutup, notif, onSimpan }) {
  const edit = !!order;
  const selesai = order?.status === 'selesai';
  const items = useLive(() => db.items.toArray(), [], []);
  const peta = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const [pelanggan, setPelanggan] = useState(order?.pelanggan || '');
  const [telepon, setTelepon] = useState(order?.telepon || '');
  const [catatan, setCatatan] = useState(order?.catatan || '');
  const [baris, setBaris] = useState(() => (order ? order.baris.map((b) => ({ ...b, key: `b${b.bid}` })) : []));
  const [dp, setDp] = useState({ jumlah: 0, metode: 'tunai', diterima: 0 });
  const [pilih, setPilih] = useState(false);
  const [galat, setGalat] = useState('');
  const [proses, setProses] = useState(false);

  const total = baris.reduce((s, b) => s + b.qty * b.harga, 0);
  const dibayar = order ? order.pembayaran.reduce((s, p) => s + p.jumlah, 0) : 0;
  const kembalianDp = dp.metode === 'tunai' && dp.diterima > 0 ? dp.diterima - dp.jumlah : null;

  const tambah = (it) =>
    setBaris((arr) => {
      const ada = arr.find((b) => b.bid == null && b.itemId === it.id);
      if (ada) return arr.map((b) => (b === ada ? { ...b, qty: b.qty + 1 } : b));
      kunciBaru += 1;
      return [...arr, { key: `n${kunciBaru}`, itemId: it.id, nama: it.nama, tipe: it.tipe, satuan: it.satuan, qty: 1, harga: it.hargaJual, terpakai: 0 }];
    });
  const ubahBaris = (key, patch) => setBaris((arr) => arr.map((b) => (b.key === key ? { ...b, ...patch } : b)));
  const hapusBaris = (key) => setBaris((arr) => arr.filter((b) => b.key !== key));
  const setQty = (b, n) => ubahBaris(b.key, { qty: Math.max(b.terpakai || 1, Math.floor(Number(n) || 1)) });

  const siap = pelanggan.trim() && baris.length > 0 && !proses;

  async function simpan(e) {
    e.preventDefault();
    setGalat('');
    setProses(true);
    try {
      const data = {
        pelanggan,
        telepon,
        catatan,
        baris: baris.map((b) => ({ bid: b.bid, itemId: b.itemId, qty: b.qty, harga: b.harga })),
      };
      if (!edit && dp.jumlah > 0) data.dp = { jumlah: dp.jumlah, metode: dp.metode, diterima: dp.metode === 'tunai' ? dp.diterima : 0 };
      const id = await simpanOrder(data, order?.id);
      const o = await db.orders.get(id);
      notif(edit ? 'Perubahan order disimpan' : `Order ${o.nomor} dibuat`);
      onSimpan(id);
    } catch (err) {
      setGalat(err.message || 'Gagal menyimpan order');
      setProses(false);
    }
  }

  return (
    <Modal
      judul={edit ? `Ubah ${order.nomor}` : 'Order kerja baru'}
      onTutup={onTutup}
      aksi={
        <button class="btn btn-besar btn-penuh" form="form-order" type="submit" disabled={!siap}>
          {proses ? 'Menyimpan…' : edit ? 'Simpan perubahan' : dp.jumlah > 0 ? 'Simpan order + DP' : 'Simpan order'}
        </button>
      }
    >
      <form id="form-order" onSubmit={simpan}>
        <label class="medan">
          <span>Nama pelanggan</span>
          <input type="text" value={pelanggan} required onInput={(e) => setPelanggan(e.currentTarget.value)} />
        </label>
        <div class="medan-dua">
          <label class="medan">
            <span>Telepon / WhatsApp (opsional)</span>
            <input type="text" inputMode="tel" value={telepon} onInput={(e) => setTelepon(e.currentTarget.value)} />
          </label>
          <label class="medan">
            <span>Pekerjaan (opsional)</span>
            <input type="text" value={catatan} placeholder="mis. bubut poros pompa" onInput={(e) => setCatatan(e.currentTarget.value)} />
          </label>
        </div>

        <h3>Jasa &amp; sparepart</h3>
        {selesai && <p class="info kecil">Order sudah Selesai: hanya harga yang bisa diubah. Untuk menambah atau mengurangi barang, kembalikan status ke Dikerjakan.</p>}
        {baris.length === 0 && <p class="info">Belum ada barang. Tekan tombol di bawah untuk menambah.</p>}

        {baris.map((b) => {
          const it = peta.get(b.itemId);
          const kurangStok = b.tipe === 'sparepart' && it && it.stok < b.qty - (b.terpakai || 0);
          return (
            <div class="baris-cart" key={b.key}>
              <div class="baris-cart-atas">
                <div>
                  <div class="item-nama">{b.nama}</div>
                  <div class="item-sub">
                    {b.tipe === 'jasa' ? 'Jasa' : `Sparepart · stok ${it ? it.stok : '?'}`}
                    {b.terpakai > 0 ? ` · sudah diambil ${b.terpakai}` : ''}
                  </div>
                </div>
                {!selesai && (
                  <button
                    type="button"
                    class="ikon-btn ikon-bahaya"
                    disabled={b.terpakai > 0}
                    title={b.terpakai > 0 ? 'Sudah diambil dari stok, kembalikan dulu' : 'Hapus'}
                    onClick={() => hapusBaris(b.key)}
                    aria-label={`Hapus ${b.nama}`}
                  >
                    🗑
                  </button>
                )}
              </div>
              <div class="baris-cart-bawah">
                <div class="stepper">
                  <button type="button" disabled={selesai || b.qty <= Math.max(b.terpakai || 0, 1)} onClick={() => setQty(b, b.qty - 1)} aria-label="Kurangi">
                    −
                  </button>
                  <input type="text" inputMode="numeric" disabled={selesai} value={b.qty} onInput={(e) => setQty(b, e.currentTarget.value)} aria-label={`Jumlah ${b.nama}`} />
                  <button type="button" disabled={selesai} onClick={() => setQty(b, b.qty + 1)} aria-label="Tambah">
                    +
                  </button>
                </div>
                <div class="harga-cart">
                  <InputRupiah nilai={b.harga} onUbah={(v) => ubahBaris(b.key, { harga: v })} aria-label={`Harga ${b.nama}`} />
                </div>
              </div>
              <div class="baris-cart-info">
                {b.harga <= 0 && <span class="pil pil-tunda">Harga belum diisi</span>}
                {kurangStok && <span class="pil pil-tunda">Stok saat ini kurang</span>}
                <strong class="subtotal">{rupiah(b.qty * b.harga)}</strong>
              </div>
            </div>
          );
        })}

        {!selesai && (
          <button type="button" class="btn btn-garis btn-penuh" onClick={() => setPilih(true)}>
            + Tambah jasa / sparepart
          </button>
        )}

        <div class="kartu kartu-bayar">
          <div class="baris-total">
            <span>Total {edit ? '' : 'perkiraan'}</span>
            <strong>{rupiah(total)}</strong>
          </div>
          {edit && dibayar > 0 && (
            <div class="baris-total">
              <span>Sudah dibayar</span>
              <strong>{rupiah(dibayar)}</strong>
            </div>
          )}
          {total <= 0 && baris.length > 0 && <p class="info kecil">Harga boleh diisi nanti, tapi pembayaran baru bisa diterima setelah ada harga.</p>}
        </div>

        {!edit && (
          <div class="kartu">
            <h3>Uang muka / DP (opsional)</h3>
            <label class="medan">
              <span>Jumlah DP</span>
              <InputRupiah nilai={dp.jumlah} onUbah={(v) => setDp({ ...dp, jumlah: v })} aria-label="Jumlah DP" />
            </label>
            {total > 0 && (
              <div class="chips">
                <button type="button" class="chip" onClick={() => setDp({ ...dp, jumlah: Math.round(total / 2) })}>
                  50%
                </button>
                <button type="button" class="chip" onClick={() => setDp({ ...dp, jumlah: total })}>
                  Lunas {rupiah(total)}
                </button>
              </div>
            )}
            <div class="segmen" role="group" aria-label="Metode DP">
              {[
                ['tunai', 'Tunai'],
                ['transfer', 'Transfer'],
              ].map(([k, t]) => (
                <button type="button" key={k} class={dp.metode === k ? 'segmen-aktif' : ''} onClick={() => setDp({ ...dp, metode: k })}>
                  {t}
                </button>
              ))}
            </div>
            {dp.metode === 'tunai' && dp.jumlah > 0 && (
              <>
                <label class="medan">
                  <span>Uang diterima (opsional, untuk kembalian)</span>
                  <InputRupiah nilai={dp.diterima} onUbah={(v) => setDp({ ...dp, diterima: v })} aria-label="Uang diterima DP" />
                </label>
                {kembalianDp !== null && (
                  <div class={`baris-total ${kembalianDp >= 0 ? 'ok' : 'bahaya'}`}>
                    <span>{kembalianDp >= 0 ? 'Kembalian' : 'Kurang'}</span>
                    <strong>{rupiah(Math.abs(kembalianDp))}</strong>
                  </div>
                )}
              </>
            )}
            {dp.jumlah > 0 && total > 0 && dp.jumlah > total && <p class="peringatan bahaya">DP melebihi total order.</p>}
          </div>
        )}

        {galat && (
          <p class="peringatan bahaya" role="alert">
            {galat}
          </p>
        )}
      </form>

      {pilih && <PilihBarang onPilih={tambah} onTutup={() => setPilih(false)} />}
    </Modal>
  );
}
