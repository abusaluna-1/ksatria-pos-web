import { useState } from 'preact/hooks';
import Modal from './Modal.jsx';
import { aturPin, cekPin, hapusPin } from '../db.js';

const JUDUL = { pasang: 'Pasang PIN', ubah: 'Ubah PIN', matikan: 'Matikan PIN' };

function KolomPin({ label, nilai, onUbah, autoFocus }) {
  return (
    <label class="medan">
      <span>{label}</span>
      <input
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        autoFocus={autoFocus}
        value={nilai}
        onInput={(e) => onUbah(e.currentTarget.value.replace(/\D/g, '').slice(0, 6))}
      />
    </label>
  );
}

/** Pasang, ubah, atau matikan PIN. Mengubah/mematikan wajib memasukkan PIN sekarang. */
export default function PinModal({ mode, onTutup, notif }) {
  const [lama, setLama] = useState('');
  const [baru, setBaru] = useState('');
  const [ulang, setUlang] = useState('');
  const [galat, setGalat] = useState('');
  const [proses, setProses] = useState(false);

  const perluLama = mode !== 'pasang';
  const perluBaru = mode !== 'matikan';
  const siap = (!perluLama || lama.length >= 4) && (!perluBaru || (baru.length >= 4 && ulang.length >= 4));

  async function simpan(e) {
    e.preventDefault();
    setGalat('');
    if (perluBaru) {
      if (!/^\d{4,6}$/.test(baru)) return setGalat('PIN baru harus 4 sampai 6 angka');
      if (baru !== ulang) return setGalat('PIN baru dan ulangannya tidak sama');
    }
    setProses(true);
    try {
      if (perluLama) {
        const h = await cekPin(lama);
        if (!h.ok) {
          setGalat(h.tunggu ? `Terlalu banyak percobaan salah. Coba lagi dalam ${h.tunggu} detik.` : `PIN sekarang salah. Sisa percobaan: ${h.sisa}`);
          setProses(false);
          return;
        }
      }
      if (mode === 'matikan') {
        await hapusPin();
        notif('PIN dimatikan');
      } else {
        await aturPin(baru);
        notif(mode === 'pasang' ? 'PIN dipasang' : 'PIN diubah');
      }
      onTutup();
    } catch (err) {
      setGalat(err.message || 'Gagal menyimpan PIN');
      setProses(false);
    }
  }

  return (
    <Modal
      judul={JUDUL[mode]}
      onTutup={onTutup}
      aksi={
        <button class="btn btn-besar btn-penuh" form="form-pin" type="submit" disabled={!siap || proses}>
          {proses ? 'Memproses…' : mode === 'matikan' ? 'Matikan PIN' : 'Simpan PIN'}
        </button>
      }
    >
      <form id="form-pin" onSubmit={simpan}>
        {perluLama && <KolomPin label="PIN sekarang" nilai={lama} onUbah={setLama} autoFocus />}
        {perluBaru && (
          <>
            <KolomPin label="PIN baru (4 sampai 6 angka)" nilai={baru} onUbah={setBaru} autoFocus={!perluLama} />
            <KolomPin label="Ulangi PIN baru" nilai={ulang} onUbah={setUlang} />
          </>
        )}
        {mode === 'pasang' && (
          <p class="peringatan tunda">
            Kalau lupa PIN, satu-satunya jalan adalah menghapus semua data di HP ini lalu memulihkan dari file backup. Pastikan sudah
            backup dulu.
          </p>
        )}
        {galat && (
          <p class="peringatan bahaya" role="alert">
            {galat}
          </p>
        )}
      </form>
    </Modal>
  );
}
