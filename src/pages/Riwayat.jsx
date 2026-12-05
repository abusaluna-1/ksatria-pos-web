import { useMemo, useState } from 'preact/hooks';
import { db, hapusPengeluaran } from '../db.js';
import { useLive } from '../hooks.js';
import { rupiah, tglWaktu, awalHari } from '../format.js';
import { hitungKas, hitungLaba } from '../laporan.js';
import PengeluaranForm from '../components/PengeluaranForm.jsx';

const RENTANG = [
  ['hari', 'Hari ini'],
  ['minggu', '7 hari'],
  ['bulan', 'Bulan ini'],
  ['semua', 'Semua'],
];

function batasAwal(rentang) {
  const sekarang = new Date();
  if (rentang === 'hari') return awalHari(sekarang);
  if (rentang === 'minggu') {
    const d = awalHari(sekarang);
    d.setDate(d.getDate() - 6);
    return d;
  }
  if (rentang === 'bulan') return new Date(sekarang.getFullYear(), sekarang.getMonth(), 1);
  return null;
}

export default function Riwayat({ onBuka, onBukaOrder, notif }) {
  const semua = useLive(() => db.transaksi.orderBy('waktu').reverse().toArray(), [], []);
  const orders = useLive(() => db.orders.toArray(), [], []);
  const keluarSemua = useLive(() => db.pengeluaran.orderBy('waktu').reverse().toArray(), [], []);
  const items = useLive(() => db.items.toArray(), [], []);
  const [rentang, setRentang] = useState('hari');
  const [formKeluar, setFormKeluar] = useState(false);
  const [laporan, setLaporan] = useState(false);

  const awal = batasAwal(rentang);
  const dalam = (iso) => !awal || new Date(iso) >= awal;

  const daftar = useMemo(() => semua.filter((t) => dalam(t.waktu)), [semua, rentang]);
  const keluar = useMemo(() => keluarSemua.filter((x) => dalam(x.waktu)), [keluarSemua, rentang]);
  const bayarOrder = useMemo(() => {
    const hasil = [];
    for (const o of orders) for (const x of o.pembayaran) if (dalam(x.waktu)) hasil.push({ ...x, order: o });
    return hasil.sort((a, b) => b.waktu.localeCompare(a.waktu));
  }, [orders, rentang]);

  const sumber = { transaksi: semua, orders, pengeluaran: keluarSemua };
  const kas = useMemo(() => hitungKas(sumber, awal), [semua, orders, keluarSemua, rentang]);
  const laba = useMemo(() => hitungLaba(sumber, awal), [semua, orders, keluarSemua, rentang]);
  const menipis = useMemo(
    () => items.filter((i) => i.aktif && i.tipe === 'sparepart' && i.stok <= Math.max(i.stokMin, 0) && (i.stokMin > 0 || i.stok <= 0)),
    [items],
  );
  const pemasukan = kas.kasir + kas.order;

  async function hapusKeluar(x) {
    if (!window.confirm(`Hapus pengeluaran ${rupiah(x.jumlah)} (${x.kategori})?`)) return;
    await hapusPengeluaran(x.id);
    notif?.('Pengeluaran dihapus');
  }

  const Sel = ({ label, nilai, kelas = '' }) => (
    <div>
      <span class="info">{label}</span>
      <strong class={kelas}>{rupiah(nilai)}</strong>
    </div>
  );

  return (
    <div>
      <div class="chips">
        {RENTANG.map(([k, t]) => (
          <button key={k} class={`chip ${rentang === k ? 'chip-aktif' : ''}`} onClick={() => setRentang(k)}>
            {t}
          </button>
        ))}
      </div>

      <div class="kartu ringkasan">
        <div>
          <span class="info">Pemasukan</span>
          <strong class="besar">{rupiah(pemasukan)}</strong>
          <span class="info">
            {daftar.length} transaksi kasir · {bayarOrder.length} pembayaran order
          </span>
        </div>
        <div class="ringkasan-rinci">
          <Sel label="Kasir" nilai={kas.kasir} />
          <Sel label="Order (DP/lunas)" nilai={kas.order} />
        </div>
        <div class="ringkasan-rinci">
          <Sel label="Masuk tunai" nilai={kas.masukTunai} />
          <Sel label="Masuk transfer" nilai={kas.masukTransfer} />
        </div>
        <div class="ringkasan-rinci">
          <Sel label="Pengeluaran" nilai={kas.keluarTunai + kas.keluarTransfer} kelas="merah" />
          <Sel label="Kas tunai bersih" nilai={kas.kasTunaiBersih} />
        </div>
        <p class="info kecil">Kas tunai bersih = tunai masuk dikurangi pengeluaran tunai pada rentang ini. Saldo awal laci tidak dihitung.</p>
      </div>

      <div class="kartu">
        <button class="btn btn-garis btn-penuh" aria-expanded={laporan} onClick={() => setLaporan(!laporan)}>
          {laporan ? 'Sembunyikan laporan laba' : 'Lihat laporan laba'}
        </button>
        {laporan && (
          <div>
            <div class="baris-total">
              <span>Penjualan</span>
              <strong>{rupiah(laba.penjualan)}</strong>
            </div>
            <div class="baris-total">
              <span>Modal sparepart terpakai</span>
              <strong>{rupiah(laba.modal)}</strong>
            </div>
            <div class="baris-total">
              <span>Laba kotor</span>
              <strong>{rupiah(laba.labaKotor)}</strong>
            </div>
            <div class="baris-total">
              <span>Pengeluaran</span>
              <strong>{rupiah(laba.pengeluaran)}</strong>
            </div>
            <div class={`baris-total ${laba.labaBersih >= 0 ? 'ok' : 'bahaya'}`}>
              <span>Laba bersih</span>
              <strong>{rupiah(laba.labaBersih)}</strong>
            </div>
            <p class="info kecil">
              Order kerja dihitung saat diserahkan (status Diambil), jadi order yang belum diambil belum masuk. Order batal dengan uang ditahan dihitung sebesar uang yang ditahan. Jasa dihitung tanpa modal; upah dan bahan jasa dicatat lewat Pengeluaran. Harga beli yang dipakai adalah harga beli saat transaksi.
            </p>
          </div>
        )}
      </div>

      {menipis.length > 0 && (
        <div class="peringatan tunda">
          <strong>Stok menipis ({menipis.length}):</strong> {menipis.slice(0, 6).map((i) => `${i.nama} (${i.stok})`).join(', ')}
          {menipis.length > 6 ? ', …' : ''}
        </div>
      )}

      <button class="btn btn-garis btn-penuh" onClick={() => setFormKeluar(true)}>
        + Catat pengeluaran
      </button>

      {daftar.length === 0 && bayarOrder.length === 0 && keluar.length === 0 && <p class="info tengah">Belum ada catatan pada rentang ini.</p>}

      <div class="daftar">
        {keluar.map((x) => (
          <div class="item" key={`k${x.id}`}>
            <div class="item-utama">
              <div class="item-nama">{x.kategori}</div>
              <div class="item-sub">
                {tglWaktu(x.waktu)} · {x.metode === 'transfer' ? 'Transfer' : 'Tunai'}
                {x.catatan ? ` · ${x.catatan}` : ''}
              </div>
            </div>
            <div class="item-kanan">
              <div class="item-harga merah">-{rupiah(x.jumlah)}</div>
              <button class="btn btn-kecil btn-garis" onClick={() => hapusKeluar(x)} aria-label={`Hapus pengeluaran ${x.kategori}`}>
                Hapus
              </button>
            </div>
          </div>
        ))}
        {bayarOrder.map((x) => (
          <button class="item item-tombol" key={`${x.order.id}-${x.pid}`} onClick={() => onBukaOrder(x.order.id)}>
            <div class="item-utama">
              <div class="item-nama">{x.order.nomor}</div>
              <div class="item-sub">
                {tglWaktu(x.waktu)} · {x.order.pelanggan}
              </div>
              <div class="item-sub">
                {x.jenis === 'refund' ? 'Pengembalian dana' : x.jenis === 'pelunasan' ? 'Pelunasan order' : 'DP order'} · {x.metode === 'transfer' ? 'Transfer' : 'Tunai'}
              </div>
            </div>
            <div class="item-kanan">
              <div class={`item-harga ${x.jumlah < 0 ? 'merah' : ''}`}>{rupiah(x.jumlah)}</div>
              <span class="pil pil-biru">Order</span>
            </div>
          </button>
        ))}
        {daftar.map((t) => (
          <button class="item item-tombol" key={t.id} onClick={() => onBuka(t)}>
            <div class="item-utama">
              <div class="item-nama">{t.nomor}</div>
              <div class="item-sub">
                {tglWaktu(t.waktu)}
                {t.pelanggan ? ` · ${t.pelanggan}` : ''}
              </div>
              <div class="item-sub">
                {t.baris.length} baris: {t.baris.map((b) => b.nama).join(', ')}
              </div>
            </div>
            <div class="item-kanan">
              <div class="item-harga">{rupiah(t.total)}</div>
              <span class="pil pil-ok">Lunas</span>
            </div>
          </button>
        ))}
      </div>

      {formKeluar && <PengeluaranForm notif={notif || (() => {})} onTutup={() => setFormKeluar(false)} />}
    </div>
  );
}
