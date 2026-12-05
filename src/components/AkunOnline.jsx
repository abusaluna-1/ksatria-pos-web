import { useState } from 'preact/hooks';
import { bacaSesi, masuk, keluar, kirimBarang, ambilBarang } from '../awan.js';

export default function AkunOnline({ notif, dataBerganti }) {
  const [sesi, setSesi] = useState(bacaSesi);
  const [email, setEmail] = useState('');
  const [sandi, setSandi] = useState('');
  const [sibuk, setSibuk] = useState(false);

  async function jalankan(kerja) {
    setSibuk(true);
    try {
      await kerja();
    } catch (e) {
      notif(e.message, 'bahaya');
    } finally {
      setSesi(bacaSesi());
      setSibuk(false);
    }
  }

  const login = (e) => {
    e.preventDefault();
    jalankan(async () => {
      const s = await masuk(email, sandi);
      setSandi('');
      notif(`Masuk sebagai ${s.nama} (${s.peran})`);
    });
  };
  const kirim = () => {
    if (!window.confirm('Kirim barang dari HP ini ke server? Data dan STOK barang yang sama di server akan ditimpa.')) return;
    jalankan(async () => notif(`${await kirimBarang()} barang terkirim`));
  };
  const ambil = () => {
    if (!window.confirm('Ambil barang dari server? Data dan STOK barang yang sama di HP ini akan ditimpa. Sebaiknya backup dulu.')) return;
    jalankan(async () => {
      const n = await ambilBarang();
      dataBerganti?.();
      notif(`${n} barang diambil dari server`);
    });
  };

  if (!sesi) {
    return (
      <form class="kartu" onSubmit={login}>
        <h3>Akun online</h3>
        <label class="medan">
          <span>Email</span>
          <input type="email" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
        </label>
        <label class="medan">
          <span>Password</span>
          <input type="password" required value={sandi} onInput={(e) => setSandi(e.currentTarget.value)} />
        </label>
        <button class="btn btn-penuh" type="submit" disabled={sibuk}>
          {sibuk ? 'Memeriksa…' : 'Masuk'}
        </button>
      </form>
    );
  }
  return (
    <section class="kartu">
      <h3>Akun online</h3>
      <p class="info">
        {sesi.nama} · <strong>{sesi.peran}</strong> · {sesi.email}
      </p>
      {sesi.peran === 'owner' && (
        <button class="btn btn-penuh" disabled={sibuk} onClick={kirim}>
          Kirim barang ke server
        </button>
      )}
      <button class="btn btn-garis btn-penuh" disabled={sibuk} onClick={ambil}>
        Ambil barang dari server
      </button>
      <button class="btn btn-garis btn-penuh" disabled={sibuk} onClick={() => { keluar(); setSesi(null); }}>
        Keluar akun
      </button>
      <p class="info kecil">Baru data barang yang disinkronkan, dan hanya saat tombol ditekan. Transaksi dan order masih di HP ini.</p>
    </section>
  );
}
