import { useEffect, useState } from 'preact/hooks';
import { cekPin, resetSemuaData } from '../db.js';

const TOMBOL = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];

/** Layar kunci PIN (muncul saat aplikasi dibuka dan setelah ditinggal lebih dari 1 menit). */
export default function Kunci({ panjang, onBuka }) {
  const [pin, setPin] = useState('');
  const [pesan, setPesan] = useState('');
  const [tunggu, setTunggu] = useState(0);
  const [sibuk, setSibuk] = useState(false);
  const [goyang, setGoyang] = useState(false);

  useEffect(() => {
    if (tunggu <= 0) return;
    const t = setInterval(() => {
      setTunggu((s) => {
        if (s <= 1) {
          clearInterval(t);
          setPesan('');
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [tunggu > 0]);

  async function coba(kode) {
    setSibuk(true);
    const h = await cekPin(kode);
    if (h.ok) {
      onBuka();
      return;
    }
    setPin('');
    setGoyang(true);
    setTimeout(() => setGoyang(false), 400);
    if (h.tunggu) {
      setTunggu(h.tunggu);
      setPesan('Terlalu banyak percobaan salah.');
    } else {
      setPesan(`PIN salah. Sisa percobaan: ${h.sisa}`);
    }
    setSibuk(false);
  }

  const tekan = (d) => {
    if (sibuk || tunggu > 0) return;
    const baru = (pin + d).slice(0, panjang);
    setPin(baru);
    setPesan('');
    if (baru.length === panjang) coba(baru);
  };
  const hapus = () => {
    if (!sibuk) setPin((p) => p.slice(0, -1));
  };

  useEffect(() => {
    const tombol = (e) => {
      if (/^\d$/.test(e.key)) tekan(e.key);
      else if (e.key === 'Backspace') hapus();
    };
    document.addEventListener('keydown', tombol);
    return () => document.removeEventListener('keydown', tombol);
  }, [pin, sibuk, tunggu]);

  async function lupa() {
    if (!window.confirm('Lupa PIN berarti SEMUA data di HP ini harus dihapus. Data hanya bisa dikembalikan dari file backup. Lanjutkan?')) return;
    if (!window.confirm('Yakin hapus semua data (barang, stok, riwayat)? Ini tidak bisa dibatalkan.')) return;
    await resetSemuaData();
  }

  return (
    <div class="kunci" role="dialog" aria-modal="true" aria-label="Kunci aplikasi">
      <h1>KSATRIA POS</h1>
      <p class="kunci-ket">Masukkan PIN</p>

      <div class={`kunci-titik ${goyang ? 'goyang' : ''}`} aria-hidden="true">
        {Array.from({ length: panjang }, (_, i) => (
          <i key={i} class={i < pin.length ? 'isi' : ''} />
        ))}
      </div>

      <p class="kunci-pesan" role="alert">
        {tunggu > 0 ? `${pesan} Coba lagi dalam ${tunggu} detik.` : pesan}
      </p>

      <div class="kunci-papan">
        {TOMBOL.map((t, i) =>
          t === '' ? (
            <span key={i} />
          ) : (
            <button
              key={i}
              type="button"
              disabled={tunggu > 0}
              aria-label={t === '⌫' ? 'Hapus' : t}
              onClick={() => (t === '⌫' ? hapus() : tekan(t))}
            >
              {t}
            </button>
          ),
        )}
      </div>

      <button type="button" class="kunci-lupa" onClick={lupa}>
        Lupa PIN?
      </button>
    </div>
  );
}
