// Format angka, tanggal, dan CSV (Bahasa Indonesia).

const pisahRibuan = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** 150000 -> "Rp150.000" */
export function rupiah(n) {
  const v = Math.round(Number(n) || 0);
  return (v < 0 ? '-' : '') + 'Rp' + pisahRibuan(Math.abs(v));
}

/** 150000 -> "150.000" (kosong jika 0), untuk isi kolom input */
export function ribuan(n) {
  const v = Math.round(Number(n) || 0);
  return v ? pisahRibuan(v) : '';
}

/** "150.000" -> 150000 (hanya digit yang dihitung) */
export function angka(teks) {
  const d = String(teks ?? '').replace(/[^\d]/g, '');
  return d ? parseInt(d, 10) : 0;
}

/** Kunci tanggal lokal: 20261202 */
export function kunciTanggal(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

export function awalHari(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function tglWaktu(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function tglSaja(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

const csvSel = (v) => {
  const s = String(v ?? '');
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Riwayat transaksi -> CSV (pemisah titik koma, cocok untuk Excel versi Indonesia) */
export function transaksiKeCsv(daftar) {
  const kepala = ['Nomor', 'Waktu', 'Pelanggan', 'Jenis', 'Nama', 'Jumlah', 'Satuan', 'Harga', 'Subtotal', 'Total Transaksi'];
  const baris = [kepala.join(';')];
  for (const t of daftar) {
    for (const b of t.baris) {
      baris.push(
        [
          t.nomor,
          tglWaktu(t.waktu),
          t.pelanggan,
          b.tipe === 'jasa' ? 'Jasa' : 'Sparepart',
          b.nama,
          b.qty,
          b.satuan,
          b.harga,
          b.subtotal,
          t.total,
        ]
          .map(csvSel)
          .join(';'),
      );
    }
  }
  return '﻿' + baris.join('\r\n');
}

const LABEL_STATUS = { baru: 'Baru', dikerjakan: 'Dikerjakan', selesai: 'Selesai', diambil: 'Diambil', batal: 'Batal' };

/** Label status bayar untuk tampilan & CSV: 'Belum bayar' | 'DP' | 'Lunas' */
export function labelStatusBayar(o) {
  const total = o.baris.reduce((s, b) => s + b.qty * b.harga, 0);
  const dibayar = o.pembayaran.reduce((s, p) => s + p.jumlah, 0);
  if (dibayar <= 0) return 'Belum bayar';
  return dibayar >= total && total > 0 ? 'Lunas' : 'DP';
}

export const labelStatusKerja = (s) => LABEL_STATUS[s] || s;

/** Order Kerja -> CSV (satu baris per item; pemisah titik koma, cocok untuk Excel versi Indonesia) */
export function orderKeCsv(daftar) {
  const kepala = ['Nomor', 'Dibuat', 'Pelanggan', 'Telepon', 'Status Kerja', 'Status Bayar', 'Jenis', 'Nama', 'Jumlah', 'Satuan', 'Harga', 'Subtotal', 'Total Order', 'Dibayar', 'Sisa'];
  const baris = [kepala.join(';')];
  for (const o of daftar) {
    const total = o.baris.reduce((s, b) => s + b.qty * b.harga, 0);
    const dibayar = o.pembayaran.reduce((s, p) => s + p.jumlah, 0);
    for (const b of o.baris) {
      baris.push(
        [
          o.nomor,
          tglWaktu(o.dibuat),
          o.pelanggan,
          o.telepon,
          labelStatusKerja(o.status),
          labelStatusBayar(o),
          b.tipe === 'jasa' ? 'Jasa' : 'Sparepart',
          b.nama,
          b.qty,
          b.satuan,
          b.harga,
          b.qty * b.harga,
          total,
          dibayar,
          total - dibayar,
        ]
          .map(csvSel)
          .join(';'),
      );
    }
  }
  return '﻿' + baris.join('\r\n');
}

// ---------- Teks untuk WhatsApp ----------

/** 0812-3456-789 / +62812... -> 62812... (kosong bila tidak masuk akal) */
export function nomorWa(telepon) {
  let d = String(telepon ?? '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return /^62\d{8,13}$/.test(d) ? d : '';
}

const kepalaTeks = (p) => [p.namaToko && `*${p.namaToko}*`, p.alamat, p.telepon && `Telp. ${p.telepon}`].filter(Boolean);

/** Struk kasir sebagai teks WhatsApp */
export function teksStruk(t, p) {
  const baris = t.baris.map((b) => `- ${b.nama}: ${b.qty} ${b.satuan} x ${rupiah(b.harga)} = ${rupiah(b.subtotal)}`);
  return [
    ...kepalaTeks(p),
    '',
    `Struk ${t.nomor}`,
    tglWaktu(t.waktu),
    t.pelanggan ? `Pelanggan: ${t.pelanggan}` : false,
    '',
    ...baris,
    '',
    `*TOTAL ${rupiah(t.total)}*`,
    `Tunai ${rupiah(t.bayar)} | Kembali ${rupiah(t.kembalian)}`,
    '',
    p.footerStruk || 'Terima kasih',
  ]
    .filter((x) => x !== undefined && x !== null && x !== false)
    .join('\n');
}

/** Nota order kerja sebagai teks WhatsApp (rincian, pembayaran, sisa) */
export function teksNota(o, p) {
  const total = o.baris.reduce((s, b) => s + b.qty * b.harga, 0);
  const dibayar = o.pembayaran.reduce((s, x) => s + x.jumlah, 0);
  const label = { dp: 'DP', pelunasan: 'Pelunasan', refund: 'Dikembalikan' };
  return [
    ...kepalaTeks(p),
    '',
    `Nota Order Kerja ${o.nomor}`,
    `Pelanggan: ${o.pelanggan}`,
    o.catatan ? `Pekerjaan: ${o.catatan}` : false,
    o.status === 'batal' ? '*DIBATALKAN*' : false,
    '',
    ...o.baris.map((b) => `- ${b.nama}: ${b.qty} ${b.satuan} x ${rupiah(b.harga)} = ${rupiah(b.qty * b.harga)}`),
    '',
    `*TOTAL ${rupiah(total)}*`,
    ...o.pembayaran.map((x) => `${label[x.jenis] || x.jenis} (${x.metode === 'transfer' ? 'transfer' : 'tunai'}, ${tglSaja(x.waktu)}): ${rupiah(x.jumlah)}`),
    o.status !== 'batal' ? `*Sisa ${rupiah(Math.max(total - dibayar, 0))}*${total > 0 && dibayar >= total ? ' (LUNAS)' : ''}` : false,
    '',
    p.footerStruk || 'Terima kasih',
  ]
    .filter((x) => x !== undefined && x !== null && x !== false)
    .join('\n');
}

/** Alamat wa.me. Tanpa nomor yang sah, WhatsApp membuka pilihan kontak. */
export const linkWa = (teks, telepon) => `https://wa.me/${nomorWa(telepon)}?text=${encodeURIComponent(teks)}`;
