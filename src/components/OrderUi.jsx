import { dibayarOrder, statusBayar } from '../db.js';
import { labelStatusKerja, rupiah } from '../format.js';

const KELAS_STATUS = { baru: 'pil-abu', dikerjakan: 'pil-biru', selesai: 'pil-ok', diambil: 'pil-abu', batal: 'pil-bahaya' };

export const PilStatus = ({ status }) => <span class={`pil ${KELAS_STATUS[status] || 'pil-abu'}`}>{labelStatusKerja(status)}</span>;

/** Status bayar (hijau = lunas, oranye = belum/DP). Tidak ditampilkan untuk order batal. */
export function PilBayar({ order }) {
  if (order.status === 'batal') return null;
  const s = statusBayar(order);
  if (s === 'lunas') return <span class="pil pil-ok">Lunas</span>;
  if (s === 'dp') return <span class="pil pil-tunda">DP {rupiah(dibayarOrder(order))}</span>;
  return <span class="pil pil-tunda">Belum bayar</span>;
}

export const LABEL_BAYAR = { dp: 'DP', pelunasan: 'Pelunasan', refund: 'Pengembalian dana' };
