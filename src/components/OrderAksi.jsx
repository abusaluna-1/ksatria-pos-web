import { useState } from 'preact/hooks';
import Modal from './Modal.jsx';
import InputRupiah from './InputRupiah.jsx';
import { db, bayarOrder, ambilSparepart, kembalikanSparepart, batalkanOrder, dibayarOrder, sisaOrder } from '../db.js';
import { useLive } from '../hooks.js';
import { rupiah } from '../format.js';

/** Ambil sparepart dari stok untuk pekerjaan ini (stok berkurang), atau kembalikan ke stok. */
export function PakaiModal({ order, bid, mode, onTutup, notif }) {
  const b = order.baris.find((x) => x.bid === bid);
  const item = useLive(() => db.items.get(b.itemId), [b.itemId], undefined);
  const maks = mode === 'ambil' ? b.qty - b.terpakai : b.terpakai;
  const [qty, setQty] = useState(maks);
  const [galat, setGalat] = useState('');
  const [proses, setProses] = useState(false);
  const ambil = mode === 'ambil';

  async function kirim(e) {
    e.preventDefault();
    setGalat('');
    setProses(true);
    try {
      await (ambil ? ambilSparepart : kembalikanSparepart)(order.id, bid, qty);
      notif(ambil ? `${qty} ${b.nama} diambil dari stok` : `${qty} ${b.nama} dikembalikan ke stok`);
      onTutup();
    } catch (err) {
      setGalat(err.message);
      setProses(false);
    }
  }

  return (
    <Modal
      judul={ambil ? 'Ambil dari stok' : 'Kembalikan ke stok'}
      onTutup={onTutup}
      aksi={
        <button class="btn btn-besar btn-penuh" form="form-pakai" type="submit" disabled={proses || qty < 1 || qty > maks}>
          {ambil ? 'Ambil dari stok' : 'Kembalikan ke stok'}
        </button>
      }
    >
      <form id="form-pakai" onSubmit={kirim}>
        <p>
          <strong>{b.nama}</strong>
          <br />
          <span class="info">
            Di order: {b.qty} {b.satuan} · sudah diambil: {b.terpakai} · stok sekarang: {item ? item.stok : '?'}
          </span>
        </p>
        <label class="medan">
          <span>{ambil ? 'Jumlah yang dipakai sekarang' : 'Jumlah yang dikembalikan'}</span>
          <InputRupiah awalan="" nilai={qty} onUbah={setQty} aria-label="Jumlah" />
        </label>
        <p class="info kecil">
          {ambil ? 'Stok berkurang sebanyak ini. Ambil hanya saat barangnya benar-benar dipakai untuk pekerjaan.' : 'Stok bertambah sebanyak ini.'}
        </p>
        {galat && <p class="peringatan bahaya" role="alert">{galat}</p>}
      </form>
    </Modal>
  );
}

/** Terima DP atau pelunasan (tunai / transfer). Tidak boleh melebihi sisa tagihan. */
export function BayarModal({ order, onTutup, notif }) {
  const sisa = sisaOrder(order);
  const [jumlah, setJumlah] = useState(0);
  const [metode, setMetode] = useState('tunai');
  const [diterima, setDiterima] = useState(0);
  const [catatan, setCatatan] = useState('');
  const [galat, setGalat] = useState('');
  const [proses, setProses] = useState(false);
  const kembalian = metode === 'tunai' && diterima > 0 ? diterima - jumlah : null;
  const siap = !proses && jumlah >= 1 && jumlah <= sisa && (kembalian === null || kembalian >= 0);

  async function kirim(e) {
    e.preventDefault();
    setGalat('');
    setProses(true);
    try {
      const rec = await bayarOrder(order.id, { jumlah, metode, diterima: metode === 'tunai' ? diterima : 0, catatan });
      const p = rec.pembayaran.at(-1);
      notif(`${p.jenis === 'pelunasan' ? 'Pelunasan' : 'DP'} ${rupiah(p.jumlah)} diterima`);
      onTutup();
    } catch (err) {
      setGalat(err.message);
      setProses(false);
    }
  }

  return (
    <Modal
      judul="Terima pembayaran"
      onTutup={onTutup}
      aksi={
        <button class="btn btn-besar btn-penuh" form="form-bayar" type="submit" disabled={!siap}>
          {proses ? 'Menyimpan…' : jumlah > 0 ? `Terima ${rupiah(jumlah)}` : 'Terima pembayaran'}
        </button>
      }
    >
      <form id="form-bayar" onSubmit={kirim}>
        <div class="kartu">
          <div class="baris-total">
            <span>Total order</span>
            <strong>{rupiah(sisa + dibayarOrder(order))}</strong>
          </div>
          <div class="baris-total">
            <span>Sudah dibayar</span>
            <strong>{rupiah(dibayarOrder(order))}</strong>
          </div>
          <div class="baris-total tunda">
            <span>Sisa tagihan</span>
            <strong>{rupiah(sisa)}</strong>
          </div>
        </div>
        <label class="medan">
          <span>Jumlah dibayar</span>
          <InputRupiah nilai={jumlah} onUbah={setJumlah} aria-label="Jumlah dibayar" />
        </label>
        <div class="chips">
          <button type="button" class="chip" onClick={() => setJumlah(sisa)}>
            Lunasi {rupiah(sisa)}
          </button>
          {sisa > 1 && (
            <button type="button" class="chip" onClick={() => setJumlah(Math.round(sisa / 2))}>
              Setengah sisa
            </button>
          )}
        </div>
        <div class="segmen" role="group" aria-label="Metode bayar">
          {[
            ['tunai', 'Tunai'],
            ['transfer', 'Transfer'],
          ].map(([k, t]) => (
            <button type="button" key={k} class={metode === k ? 'segmen-aktif' : ''} onClick={() => setMetode(k)}>
              {t}
            </button>
          ))}
        </div>
        {metode === 'tunai' && (
          <label class="medan">
            <span>Uang diterima (opsional, untuk kembalian)</span>
            <InputRupiah nilai={diterima} onUbah={setDiterima} aria-label="Uang diterima" />
          </label>
        )}
        {kembalian !== null && jumlah > 0 && (
          <div class={`baris-total ${kembalian >= 0 ? 'ok' : 'bahaya'}`}>
            <span>{kembalian >= 0 ? 'Kembalian' : 'Kurang'}</span>
            <strong>{rupiah(Math.abs(kembalian))}</strong>
          </div>
        )}
        <label class="medan">
          <span>Catatan (opsional)</span>
          <input type="text" value={catatan} onInput={(e) => setCatatan(e.currentTarget.value)} />
        </label>
        {jumlah > sisa && <p class="peringatan bahaya">Jumlah melebihi sisa tagihan.</p>}
        {galat && <p class="peringatan bahaya" role="alert">{galat}</p>}
      </form>
    </Modal>
  );
}

/** Batalkan order. Stok hanya kembali sebanyak yang dipilih; tidak ada pengembalian otomatis. */
export function BatalModal({ order, onTutup, notif }) {
  const terambil = order.baris.filter((b) => b.tipe === 'sparepart' && b.terpakai > 0);
  const dibayar = dibayarOrder(order);
  const [kembali, setKembali] = useState({});
  const [dana, setDana] = useState('');
  const [metodeRefund, setMetodeRefund] = useState('tunai');
  const [alasan, setAlasan] = useState('');
  const [galat, setGalat] = useState('');
  const [proses, setProses] = useState(false);

  const lengkap = terambil.every((b) => kembali[b.bid] !== undefined) && (dibayar <= 0 || dana);

  async function kirim(e) {
    e.preventDefault();
    if (!window.confirm(`Batalkan order ${order.nomor}? Ini tidak bisa dibatalkan lagi.`)) return;
    setGalat('');
    setProses(true);
    try {
      await batalkanOrder(order.id, { kembali, danaBatal: dibayar > 0 ? dana : undefined, metodeRefund, alasan });
      notif(`Order ${order.nomor} dibatalkan`);
      onTutup(true);
    } catch (err) {
      setGalat(err.message);
      setProses(false);
    }
  }

  return (
    <Modal
      judul="Batalkan order"
      onTutup={() => onTutup(false)}
      aksi={
        <button class="btn btn-besar btn-penuh btn-bahaya-isi" form="form-batal" type="submit" disabled={!lengkap || proses}>
          {proses ? 'Memproses…' : 'Batalkan order'}
        </button>
      }
    >
      <form id="form-batal" onSubmit={kirim}>
        <p>
          <strong>{order.nomor}</strong> · {order.pelanggan}
        </p>

        {terambil.length > 0 && (
          <div class="kartu">
            <h3>Sparepart yang sudah diambil dari stok</h3>
            <p class="info kecil">Pilih berapa yang benar-benar dikembalikan ke rak. Hanya jumlah ini yang menambah stok.</p>
            {terambil.map((b) => (
              <div class="medan" key={b.bid}>
                <span>
                  {b.nama} (diambil {b.terpakai} {b.satuan})
                </span>
                <div class="chips">
                  <button type="button" class={`chip ${kembali[b.bid] === b.terpakai ? 'chip-aktif' : ''}`} onClick={() => setKembali({ ...kembali, [b.bid]: b.terpakai })}>
                    Kembali semua ({b.terpakai})
                  </button>
                  <button type="button" class={`chip ${kembali[b.bid] === 0 ? 'chip-aktif' : ''}`} onClick={() => setKembali({ ...kembali, [b.bid]: 0 })}>
                    Tidak kembali (0)
                  </button>
                </div>
                {b.terpakai > 1 && (
                  <InputRupiah
                    awalan=""
                    nilai={kembali[b.bid] ?? 0}
                    onUbah={(v) => setKembali({ ...kembali, [b.bid]: Math.min(v, b.terpakai) })}
                    aria-label={`Jumlah kembali ${b.nama}`}
                  />
                )}
              </div>
            ))}
          </div>
        )}

        {dibayar > 0 && (
          <div class="kartu">
            <h3>Uang yang sudah diterima: {rupiah(dibayar)}</h3>
            <div class="segmen" role="group" aria-label="Nasib dana">
              <button type="button" class={dana === 'dikembalikan' ? 'segmen-aktif' : ''} onClick={() => setDana('dikembalikan')}>
                Dikembalikan
              </button>
              <button type="button" class={dana === 'ditahan' ? 'segmen-aktif' : ''} onClick={() => setDana('ditahan')}>
                Ditahan
              </button>
            </div>
            {dana === 'dikembalikan' && (
              <div class="segmen" role="group" aria-label="Metode pengembalian">
                {[
                  ['tunai', 'Tunai'],
                  ['transfer', 'Transfer'],
                ].map(([k, t]) => (
                  <button type="button" key={k} class={metodeRefund === k ? 'segmen-aktif' : ''} onClick={() => setMetodeRefund(k)}>
                    {t}
                  </button>
                ))}
              </div>
            )}
            <p class="info kecil">
              {dana === 'ditahan' ? 'Uang tetap tercatat sebagai pemasukan (mis. jasa sudah dikerjakan sebagian).' : dana === 'dikembalikan' ? 'Dicatat sebagai pengembalian dana, pemasukan berkurang sebesar jumlah itu.' : 'Pilih salah satu.'}
            </p>
          </div>
        )}

        <label class="medan">
          <span>Alasan (opsional)</span>
          <input type="text" value={alasan} onInput={(e) => setAlasan(e.currentTarget.value)} />
        </label>
        {galat && <p class="peringatan bahaya" role="alert">{galat}</p>}
      </form>
    </Modal>
  );
}
