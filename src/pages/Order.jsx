import { useEffect, useMemo, useState } from 'preact/hooks';
import Modal from '../components/Modal.jsx';
import OrderForm from '../components/OrderForm.jsx';
import { PakaiModal, BayarModal, BatalModal } from '../components/OrderAksi.jsx';
import { PilStatus, PilBayar, LABEL_BAYAR } from '../components/OrderUi.jsx';
import { db, ubahStatusOrder, totalOrder, dibayarOrder, sisaOrder, statusBayar } from '../db.js';
import { useLive } from '../hooks.js';
import { rupiah, tglWaktu } from '../format.js';

const FILTER = [
  ['aktif', 'Aktif'],
  ['diambil', 'Diambil'],
  ['batal', 'Batal'],
  ['semua', 'Semua'],
];
const AKTIF = ['baru', 'dikerjakan', 'selesai'];

function OrderDetail({ id, onTutup, notif, onNota }) {
  const order = useLive(() => db.orders.get(id), [id], undefined);
  const [modal, setModal] = useState(null); // {jenis, bid?}
  const [galat, setGalat] = useState('');

  if (!order) return null;
  const total = totalOrder(order);
  const dibayar = dibayarOrder(order);
  const sisa = sisaOrder(order);
  const buka = AKTIF.includes(order.status);
  const bisaPakai = order.status === 'baru' || order.status === 'dikerjakan';
  const lunas = statusBayar(order) === 'lunas';

  async function ganti(status) {
    setGalat('');
    try {
      await ubahStatusOrder(order.id, status);
      notif(status === 'diambil' ? 'Order diserahkan ke pelanggan' : `Status: ${status}`);
    } catch (e) {
      setGalat(e.message);
    }
  }

  const aksiUtama = (() => {
    if (order.status === 'baru') return { teks: 'Mulai dikerjakan', ke: 'dikerjakan' };
    if (order.status === 'dikerjakan') return { teks: 'Tandai selesai', ke: 'selesai' };
    if (order.status === 'selesai') return { teks: 'Serahkan ke pelanggan', ke: 'diambil', mati: !lunas };
    return null;
  })();

  return (
    <Modal
      judul={order.nomor}
      onTutup={onTutup}
      aksi={
        <>
          <button class="btn btn-garis" onClick={() => onNota(order)}>
            Nota
          </button>
          {buka && sisa > 0 && total > 0 && (
            <button class="btn btn-garis" onClick={() => setModal({ jenis: 'bayar' })}>
              Terima bayar
            </button>
          )}
          {aksiUtama && (
            <button class="btn" disabled={aksiUtama.mati} onClick={() => ganti(aksiUtama.ke)}>
              {aksiUtama.teks}
            </button>
          )}
        </>
      }
    >
      <div class="kartu">
        <div class="baris-total">
          <strong>{order.pelanggan}</strong>
          <span>
            <PilStatus status={order.status} /> <PilBayar order={order} />
          </span>
        </div>
        {order.telepon && <div class="info">Telp. {order.telepon}</div>}
        {order.catatan && <div class="info">{order.catatan}</div>}
        <div class="info kecil">Dibuat {tglWaktu(order.dibuat)}</div>
        {order.status === 'batal' && order.batal && (
          <p class="peringatan bahaya">
            Dibatalkan {tglWaktu(order.batal.waktu)}
            {order.batal.alasan ? ` · ${order.batal.alasan}` : ''}
            {order.batal.danaBatal === 'ditahan' ? ` · Uang ${rupiah(dibayar)} ditahan` : ''}
            {order.batal.danaBatal === 'dikembalikan' ? ' · Uang dikembalikan' : ''}
          </p>
        )}
      </div>

      <h3>Pekerjaan</h3>
      {order.baris.map((b) => (
        <div class="baris-cart" key={b.bid}>
          <div class="baris-cart-atas">
            <div>
              <div class="item-nama">{b.nama}</div>
              <div class="item-sub">
                {b.qty} {b.satuan} x {rupiah(b.harga)}
              </div>
            </div>
            <strong class="subtotal">{rupiah(b.qty * b.harga)}</strong>
          </div>
          {b.tipe === 'sparepart' && (
            <div class="baris-cart-info">
              <span class={`pil ${b.terpakai === b.qty ? 'pil-ok' : 'pil-tunda'}`}>
                {order.status === 'batal'
                  ? `Diambil ${b.terpakai}, kembali ${b.dikembalikan || 0}`
                  : `Diambil dari stok ${b.terpakai}/${b.qty}`}
              </span>
              {bisaPakai && b.terpakai < b.qty && (
                <button class="btn btn-kecil" onClick={() => setModal({ jenis: 'ambil', bid: b.bid })}>
                  Ambil dari stok
                </button>
              )}
              {bisaPakai && b.terpakai > 0 && (
                <button class="btn btn-kecil btn-garis" onClick={() => setModal({ jenis: 'kembali', bid: b.bid })}>
                  Kembalikan
                </button>
              )}
            </div>
          )}
        </div>
      ))}

      <div class="kartu kartu-bayar">
        <div class="baris-total">
          <span>Total</span>
          <strong>{rupiah(total)}</strong>
        </div>
        <div class="baris-total">
          <span>Dibayar</span>
          <strong>{rupiah(dibayar)}</strong>
        </div>
        {order.status !== 'batal' && (
          <div class={`baris-total ${sisa > 0 ? 'tunda' : 'ok'}`}>
            <span>Sisa</span>
            <strong>{rupiah(Math.max(sisa, 0))}</strong>
          </div>
        )}
      </div>

      {order.pembayaran.length > 0 && (
        <>
          <h3>Pembayaran</h3>
          {order.pembayaran.map((x) => (
            <div class="baris-total" key={x.pid}>
              <span>
                {LABEL_BAYAR[x.jenis] || x.jenis} · {x.metode === 'transfer' ? 'Transfer' : 'Tunai'}
                <br />
                <small class="info">{tglWaktu(x.waktu)}</small>
              </span>
              <strong class={x.jumlah < 0 ? 'merah' : ''}>{rupiah(x.jumlah)}</strong>
            </div>
          ))}
        </>
      )}

      {buka && order.status === 'selesai' && !lunas && <p class="info kecil">Order baru bisa diserahkan setelah lunas.</p>}
      {galat && <p class="peringatan bahaya" role="alert">{galat}</p>}

      {buka && (
        <div class="aksi-sekunder">
          {order.status !== 'baru' && (
            <button class="btn btn-kecil btn-garis" onClick={() => ganti(order.status === 'selesai' ? 'dikerjakan' : 'baru')}>
              ← Mundur ke {order.status === 'selesai' ? 'Dikerjakan' : 'Baru'}
            </button>
          )}
          <button class="btn btn-kecil btn-garis" onClick={() => setModal({ jenis: 'ubah' })}>
            Ubah order
          </button>
          <button class="btn btn-kecil btn-bahaya" onClick={() => setModal({ jenis: 'batal' })}>
            Batalkan
          </button>
        </div>
      )}

      {modal?.jenis === 'bayar' && <BayarModal order={order} notif={notif} onTutup={() => setModal(null)} />}
      {(modal?.jenis === 'ambil' || modal?.jenis === 'kembali') && (
        <PakaiModal order={order} bid={modal.bid} mode={modal.jenis} notif={notif} onTutup={() => setModal(null)} />
      )}
      {modal?.jenis === 'batal' && (
        <BatalModal
          order={order}
          notif={notif}
          onTutup={(selesai) => {
            setModal(null);
            if (selesai) onTutup();
          }}
        />
      )}
      {modal?.jenis === 'ubah' && <OrderForm order={order} notif={notif} onTutup={() => setModal(null)} onSimpan={() => setModal(null)} />}
    </Modal>
  );
}

export default function Order({ notif, onNota, fokus, bersihFokus }) {
  const semua = useLive(() => db.orders.orderBy('dibuat').reverse().toArray(), [], []);
  const [filter, setFilter] = useState('aktif');
  const [cari, setCari] = useState('');
  const [form, setForm] = useState(false);
  const [detail, setDetail] = useState(null);

  // Dibuka dari Riwayat
  useEffect(() => {
    if (fokus) {
      setDetail(fokus);
      bersihFokus?.();
    }
  }, [fokus]);

  const daftar = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return semua.filter((o) => {
      if (filter === 'aktif' && !AKTIF.includes(o.status)) return false;
      if (filter === 'diambil' && o.status !== 'diambil') return false;
      if (filter === 'batal' && o.status !== 'batal') return false;
      return !q || o.pelanggan.toLowerCase().includes(q) || o.nomor.toLowerCase().includes(q) || o.telepon.includes(q);
    });
  }, [semua, filter, cari]);

  return (
    <div>
      <button class="btn btn-besar btn-penuh" onClick={() => setForm(true)}>
        + Order kerja baru
      </button>
      <input type="search" class="cari" placeholder="Cari pelanggan, nomor, telepon" value={cari} onInput={(e) => setCari(e.currentTarget.value)} aria-label="Cari order" />
      <div class="chips">
        {FILTER.map(([k, t]) => (
          <button key={k} class={`chip ${filter === k ? 'chip-aktif' : ''}`} onClick={() => setFilter(k)}>
            {t}
          </button>
        ))}
      </div>

      {daftar.length === 0 && <p class="info tengah">{semua.length === 0 ? 'Belum ada order kerja.' : 'Tidak ada order pada filter ini.'}</p>}

      <div class="daftar">
        {daftar.map((o) => (
          <button class="item item-tombol" key={o.id} onClick={() => setDetail(o.id)}>
            <div class="item-utama">
              <div class="item-nama">{o.pelanggan}</div>
              <div class="item-sub">
                {o.nomor} · {tglWaktu(o.dibuat)}
              </div>
              <div class="item-sub">{o.baris.map((b) => b.nama).join(', ')}</div>
              <div class="pil-baris">
                <PilStatus status={o.status} /> <PilBayar order={o} />
              </div>
            </div>
            <div class="item-kanan">
              <div class="item-harga">{rupiah(totalOrder(o))}</div>
              {o.status !== 'batal' && sisaOrder(o) > 0 && totalOrder(o) > 0 && <span class="info kecil">sisa {rupiah(sisaOrder(o))}</span>}
            </div>
          </button>
        ))}
      </div>

      {form && (
        <OrderForm
          notif={notif}
          onTutup={() => setForm(false)}
          onSimpan={(id) => {
            setForm(false);
            setDetail(id);
          }}
        />
      )}
      {detail != null && <OrderDetail id={detail} notif={notif} onNota={onNota} onTutup={() => setDetail(null)} />}
    </div>
  );
}
