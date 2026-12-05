// Perhitungan laporan (fungsi murni, mudah dites). Semua uang dalam Rupiah bulat.
//
// Aturan laba (sengaja sederhana dan tertulis di layar Riwayat):
// - Penjualan kasir: dihitung pada tanggal transaksi.
// - Order kerja: dihitung SAAT DISERAHKAN (status Diambil), pada tanggal diserahkan. Order yang belum diambil belum dihitung.
// - Order batal dengan uang ditahan: uang yang ditahan dihitung sebagai penjualan pada tanggal batal.
// - Modal = harga beli sparepart yang benar-benar terpakai (untuk order batal: yang tidak dikembalikan ke rak).
// - Jasa dihitung tanpa modal (upah dan bahan jasa dicatat lewat Pengeluaran).
// - Laba bersih = penjualan - modal - pengeluaran pada rentang yang sama.

const dalam = (iso, awal) => !awal || new Date(iso) >= awal;
const jumlahTotal = (o) => o.baris.reduce((s, b) => s + b.qty * b.harga, 0);
const jumlahBayar = (o) => o.pembayaran.reduce((s, p) => s + p.jumlah, 0);

export function waktuStatus(o, status) {
  const r = (o.riwayatStatus || []).filter((x) => x.status === status).at(-1);
  return r ? r.waktu : null;
}

/** Uang masuk/keluar per metode pada rentang (kasir selalu tunai). Kas tunai bersih sudah dikurangi pengeluaran tunai. */
export function hitungKas({ transaksi, orders, pengeluaran }, awal) {
  const kasir = transaksi.filter((t) => dalam(t.waktu, awal)).reduce((s, t) => s + t.total, 0);
  let orderTunai = 0;
  let orderTransfer = 0;
  for (const o of orders) {
    for (const x of o.pembayaran) {
      if (!dalam(x.waktu, awal)) continue;
      if (x.metode === 'transfer') orderTransfer += x.jumlah;
      else orderTunai += x.jumlah;
    }
  }
  const keluar = pengeluaran.filter((x) => dalam(x.waktu, awal));
  const keluarTunai = keluar.filter((x) => x.metode === 'tunai').reduce((s, x) => s + x.jumlah, 0);
  const keluarTransfer = keluar.filter((x) => x.metode === 'transfer').reduce((s, x) => s + x.jumlah, 0);
  const masukTunai = kasir + orderTunai;
  return {
    kasir,
    order: orderTunai + orderTransfer,
    masukTunai,
    masukTransfer: orderTransfer,
    keluarTunai,
    keluarTransfer,
    kasTunaiBersih: masukTunai - keluarTunai,
  };
}

export function hitungLaba({ transaksi, orders, pengeluaran }, awal) {
  let penjualan = 0;
  let modal = 0;
  let jumlahOrderDihitung = 0;

  for (const t of transaksi) {
    if (!dalam(t.waktu, awal)) continue;
    penjualan += t.total;
    for (const b of t.baris) if (b.tipe === 'sparepart') modal += b.qty * (b.hargaBeli || 0);
  }
  for (const o of orders) {
    if (o.status === 'diambil') {
      const w = waktuStatus(o, 'diambil');
      if (!w || !dalam(w, awal)) continue;
      penjualan += jumlahTotal(o);
      for (const b of o.baris) if (b.tipe === 'sparepart') modal += b.terpakai * (b.hargaBeli || 0);
      jumlahOrderDihitung += 1;
    } else if (o.status === 'batal' && o.batal?.danaBatal === 'ditahan') {
      if (!dalam(o.batal.waktu, awal)) continue;
      penjualan += jumlahBayar(o);
      for (const b of o.baris) if (b.tipe === 'sparepart') modal += (b.terpakai - (b.dikembalikan || 0)) * (b.hargaBeli || 0);
      jumlahOrderDihitung += 1;
    }
  }
  const keluar = pengeluaran.filter((x) => dalam(x.waktu, awal)).reduce((s, x) => s + x.jumlah, 0);
  return { penjualan, modal, labaKotor: penjualan - modal, pengeluaran: keluar, labaBersih: penjualan - modal - keluar, jumlahOrderDihitung };
}
