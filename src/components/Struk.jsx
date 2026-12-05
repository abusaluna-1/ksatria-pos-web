import { rupiah, tglWaktu } from '../format.js';
import Modal from './Modal.jsx';
import { totalOrder, dibayarOrder, sisaOrder } from '../db.js';
import { labelStatusBayar, linkWa, teksNota, teksStruk } from '../format.js';

const KEPALA = (p) => (
  <>
    {p.namaToko && <div class="struk-tengah struk-tebal">{p.namaToko}</div>}
    {p.alamat && <div class="struk-tengah">{p.alamat}</div>}
    {p.telepon && <div class="struk-tengah">Telp. {p.telepon}</div>}
    {p.instagram && <div class="struk-tengah">IG: {p.instagram}</div>}
    {p.tiktok && <div class="struk-tengah">TikTok: {p.tiktok}</div>}
    {(p.namaToko || p.alamat || p.telepon || p.instagram || p.tiktok) && <hr />}
  </>
);

/** Nota order kerja: rincian, DP/pembayaran, dan sisa. Order batal ditandai jelas. */
export function NotaOrderView({ order, p }) {
  const lebar = p.lebarKertas === 80 ? 80 : 58;
  const total = totalOrder(order);
  const dibayar = dibayarOrder(order);
  return (
    <div class="struk" style={{ width: `${lebar}mm` }}>
      {KEPALA(p)}
      <div class="struk-tengah struk-tebal">NOTA ORDER KERJA</div>
      {order.status === 'batal' && <div class="struk-tengah struk-tebal">*** DIBATALKAN ***</div>}
      <div>No : {order.nomor}</div>
      <div>Tgl: {tglWaktu(order.dibuat)}</div>
      <div>Pelanggan: {order.pelanggan}</div>
      {order.telepon && <div>Telp: {order.telepon}</div>}
      {order.catatan && <div>Pekerjaan: {order.catatan}</div>}
      <hr />
      {order.baris.map((b) => (
        <div class="struk-baris" key={b.bid}>
          <div>{b.nama}</div>
          <div class="struk-kanan">
            <span>
              {b.qty} {b.satuan} x {rupiah(b.harga)}
            </span>
            <span>{rupiah(b.qty * b.harga)}</span>
          </div>
        </div>
      ))}
      <hr />
      <div class="struk-kanan struk-tebal">
        <span>TOTAL</span>
        <span>{rupiah(total)}</span>
      </div>
      {order.pembayaran.map((x) => (
        <div class="struk-kanan" key={x.pid}>
          <span>
            {x.jenis === 'refund' ? 'Dikembalikan' : x.jenis === 'pelunasan' ? 'Pelunasan' : 'DP'} ({x.metode === 'transfer' ? 'TF' : 'Tunai'})
          </span>
          <span>{rupiah(x.jumlah)}</span>
        </div>
      ))}
      {order.status !== 'batal' && (
        <>
          <div class="struk-kanan struk-tebal">
            <span>SISA</span>
            <span>{rupiah(Math.max(sisaOrder(order), 0))}</span>
          </div>
          <div class="struk-tengah struk-tebal">{labelStatusBayar(order).toUpperCase()}</div>
        </>
      )}
      <hr />
      <div class="struk-tengah">{p.footerStruk || 'Terima kasih'}</div>
    </div>
  );
}

/** Isi struk (dipakai untuk pratinjau di layar dan untuk dicetak). */
export function StrukView({ trx, p }) {
  if (trx.pembayaran) return <NotaOrderView order={trx} p={p} />;
  const lebar = p.lebarKertas === 80 ? 80 : 58;
  return (
    <div class="struk" style={{ width: `${lebar}mm` }}>
      {p.namaToko && <div class="struk-tengah struk-tebal">{p.namaToko}</div>}
      {p.alamat && <div class="struk-tengah">{p.alamat}</div>}
      {p.telepon && <div class="struk-tengah">Telp. {p.telepon}</div>}
      {p.instagram && <div class="struk-tengah">IG: {p.instagram}</div>}
      {p.tiktok && <div class="struk-tengah">TikTok: {p.tiktok}</div>}
      {(p.namaToko || p.alamat || p.telepon || p.instagram || p.tiktok) && <hr />}
      <div>No : {trx.nomor}</div>
      <div>Tgl: {tglWaktu(trx.waktu)}</div>
      {trx.pelanggan && <div>Pelanggan: {trx.pelanggan}</div>}
      <hr />
      {trx.baris.map((b, i) => (
        <div class="struk-baris" key={i}>
          <div>{b.nama}</div>
          <div class="struk-kanan">
            <span>
              {b.qty} {b.satuan} x {rupiah(b.harga)}
            </span>
            <span>{rupiah(b.subtotal)}</span>
          </div>
        </div>
      ))}
      <hr />
      <div class="struk-kanan struk-tebal">
        <span>TOTAL</span>
        <span>{rupiah(trx.total)}</span>
      </div>
      <div class="struk-kanan">
        <span>Tunai</span>
        <span>{rupiah(trx.bayar)}</span>
      </div>
      <div class="struk-kanan">
        <span>Kembali</span>
        <span>{rupiah(trx.kembalian)}</span>
      </div>
      {trx.catatan && (
        <>
          <hr />
          <div>Catatan: {trx.catatan}</div>
        </>
      )}
      <hr />
      <div class="struk-tengah">{p.footerStruk || 'Terima kasih'}</div>
    </div>
  );
}

/**
 * Chrome tidak mengenal `@page { size: 58mm auto }` (otomatis jatuh ke ukuran Letter),
 * jadi tinggi kertas dihitung dari tinggi struk di pratinjau, lalu dipasang sebelum mencetak.
 */
export function cetakStruk(lebarMm) {
  const el = document.querySelector('.struk-pratinjau .struk');
  const px = el ? el.getBoundingClientRect().height : 160;
  const tinggiMm = Math.ceil((px * 25.4) / 96) + 8; // +8mm ruang sobek
  let gaya = document.getElementById('halaman-struk');
  if (!gaya) {
    gaya = document.createElement('style');
    gaya.id = 'halaman-struk';
    document.head.appendChild(gaya);
  }
  gaya.textContent = `@page{size:${lebarMm === 80 ? 80 : 58}mm ${tinggiMm}mm;margin:0}`;
  window.print();
}

/** Pratinjau struk + tombol Cetak. */
export default function StrukModal({ trx, p, onTutup }) {
  return (
    <Modal
      judul={trx.pembayaran ? "Nota order" : "Struk"}
      onTutup={onTutup}
      aksi={
        <>
          <button class="btn btn-garis" onClick={onTutup}>
            Tutup
          </button>
          <a
            class="btn btn-garis"
            href={linkWa(trx.pembayaran ? teksNota(trx, p) : teksStruk(trx, p), trx.pembayaran ? trx.telepon : '')}
            target="_blank"
            rel="noopener noreferrer"
          >
            WhatsApp
          </a>
          <button class="btn" onClick={() => cetakStruk(p.lebarKertas)}>
            {trx.pembayaran ? 'Cetak nota' : 'Cetak struk'}
          </button>
        </>
      }
    >
      <div class="struk-pratinjau">
        <StrukView trx={trx} p={p} />
      </div>
    </Modal>
  );
}
