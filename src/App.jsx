import { useEffect, useRef, useState } from 'preact/hooks';
import { registerSW } from 'virtual:pwa-register';
import { db, infoPin } from './db.js';
import Kunci from './components/Kunci.jsx';
import { useLive, usePengaturan } from './hooks.js';
import Kasir from './pages/Kasir.jsx';
import Stok from './pages/Stok.jsx';
import Order from './pages/Order.jsx';
import Riwayat from './pages/Riwayat.jsx';
import Menu, { perluBackup } from './pages/Menu.jsx';
import StrukModal, { StrukView } from './components/Struk.jsx';

const Ikon = ({ children }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const TAB = [
  {
    id: 'kasir',
    nama: 'Kasir',
    ikon: (
      <Ikon>
        <circle cx="9" cy="20" r="1.5" />
        <circle cx="18" cy="20" r="1.5" />
        <path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L21 7H6" />
      </Ikon>
    ),
  },
  {
    id: 'stok',
    nama: 'Stok',
    ikon: (
      <Ikon>
        <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
        <path d="M3 8l9 5 9-5M12 13v8" />
      </Ikon>
    ),
  },
  {
    id: 'order',
    nama: 'Order',
    ikon: (
      <Ikon>
        <path d="M14.7 6.3a4 4 0 0 0-5 5L3 18l3 3 6.7-6.7a4 4 0 0 0 5-5l-2.4 2.4-2.6-.6-.6-2.6 2.6-2.2z" />
      </Ikon>
    ),
  },
  {
    id: 'riwayat',
    nama: 'Riwayat',
    ikon: (
      <Ikon>
        <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" />
        <path d="M9 8h6M9 12h6" />
      </Ikon>
    ),
  },
  {
    id: 'menu',
    nama: 'Menu',
    ikon: (
      <Ikon>
        <path d="M4 6h16M4 12h16M4 18h16" />
      </Ikon>
    ),
  },
];

const KUNCI_CART = 'ksatria.keranjang';

export default function App() {
  const [tab, setTab] = useState('kasir');
  const [cart, setCart] = useState([]);
  const [struk, setStruk] = useState(null);
  const [orderFokus, setOrderFokus] = useState(null);
  const [toast, setToast] = useState(null);
  const [perluMuat, setPerluMuat] = useState(false);
  const [tawaran, setTawaran] = useState(null);
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' && !navigator.onLine);
  const perbaruiSW = useRef(null);
  const timerToast = useRef(null);

  const p = usePengaturan();
  const jumlahTrx = useLive(async () => (await db.transaksi.count()) + (await db.orders.count()), [], 0);

  // Kunci PIN. pin: undefined = masih dibaca, null = tidak ada PIN, {panjang} = ada PIN.
  const pin = useLive(() => infoPin(), [], undefined);
  const [terbuka, setTerbuka] = useState(false);
  const sembunyiPada = useRef(0);
  const terkunci = !!pin && !terbuka;

  // Tanpa PIN, app selalu terbuka. Dengan begitu PIN yang baru dipasang dari Menu tidak mengunci seketika.
  useEffect(() => {
    if (pin === null) setTerbuka(true);
  }, [pin]);

  // Kunci otomatis bila aplikasi ditinggal lebih dari 1 menit (keranjang tetap aman).
  useEffect(() => {
    const berubah = () => {
      if (document.visibilityState === 'hidden') {
        sembunyiPada.current = Date.now();
      } else if (pin && sembunyiPada.current && Date.now() - sembunyiPada.current > 60_000) {
        setTerbuka(false);
      }
    };
    document.addEventListener('visibilitychange', berubah);
    return () => document.removeEventListener('visibilitychange', berubah);
  }, [pin]);

  // Keranjang tersimpan di HP supaya tidak hilang bila aplikasi dimuat ulang atau dimatikan Android.
  // Saat dimuat, tiap baris dicocokkan dengan data barang (masih ada, aktif, nama & jenis sama).
  const cartSiap = useRef(false);
  useEffect(() => {
    (async () => {
      try {
        const mentah = JSON.parse(localStorage.getItem(KUNCI_CART) || '[]');
        if (Array.isArray(mentah) && mentah.length) {
          const barang = await db.items.bulkGet(mentah.map((b) => b?.itemId));
          const sah = mentah.filter((b, i) => {
            const it = barang[i];
            return (
              it && it.aktif && it.nama === b.nama && it.tipe === b.tipe &&
              Number.isInteger(b.qty) && b.qty >= 1 && Number.isInteger(b.harga) && b.harga >= 0
            );
          });
          setCart(sah);
        }
      } catch {
        /* penyimpanan diblokir atau isinya rusak: mulai dengan keranjang kosong */
      }
      cartSiap.current = true;
    })();
  }, []);
  useEffect(() => {
    if (!cartSiap.current) return;
    try {
      localStorage.setItem(KUNCI_CART, JSON.stringify(cart));
    } catch {
      /* abaikan */
    }
  }, [cart]);

  const notif = (teks, jenis = 'ok') => {
    clearTimeout(timerToast.current);
    setToast({ teks, jenis });
    timerToast.current = setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    perbaruiSW.current = registerSW({
      onNeedRefresh: () => setPerluMuat(true),
      onOfflineReady: () => notif('Siap dipakai tanpa internet'),
    });
    navigator.storage?.persist?.();

    const naik = () => setOffline(false);
    const turun = () => setOffline(true);
    const tawarkan = (e) => {
      e.preventDefault();
      setTawaran(e);
    };
    const terpasang = () => setTawaran(null);
    window.addEventListener('online', naik);
    window.addEventListener('offline', turun);
    window.addEventListener('beforeinstallprompt', tawarkan);
    window.addEventListener('appinstalled', terpasang);
    return () => {
      window.removeEventListener('online', naik);
      window.removeEventListener('offline', turun);
      window.removeEventListener('beforeinstallprompt', tawarkan);
      window.removeEventListener('appinstalled', terpasang);
    };
  }, []);

  // ---- keranjang ----
  const tambah = (item) => {
    const ada = cart.find((b) => b.itemId === item.id);
    if (item.tipe === 'sparepart') {
      const sudah = ada ? ada.qty : 0;
      if (sudah + 1 > item.stok) {
        notif(`Stok "${item.nama}" hanya ${item.stok}`, 'bahaya');
        return;
      }
    }
    if (ada) {
      setCart(cart.map((b) => (b.itemId === item.id ? { ...b, qty: b.qty + 1 } : b)));
    } else {
      setCart([
        ...cart,
        {
          itemId: item.id,
          nama: item.nama,
          tipe: item.tipe,
          satuan: item.satuan,
          harga: item.hargaJual,
          hargaMaster: item.hargaJual,
          qty: 1,
        },
      ]);
    }
    notif(`${item.nama} ditambahkan`);
  };
  const ubah = (itemId, patch) => setCart((c) => c.map((b) => (b.itemId === itemId ? { ...b, ...patch } : b)));
  const hapus = (itemId) => setCart((c) => c.filter((b) => b.itemId !== itemId));

  const selesai = (trx) => {
    setCart([]);
    setStruk(trx);
    notif('Transaksi tersimpan');
  };

  const muatUlang = () => perbaruiSW.current?.(true); // keranjang tersimpan, aman dimuat ulang

  const pasang = tawaran
    ? async () => {
        tawaran.prompt();
        await tawaran.userChoice;
        setTawaran(null);
      }
    : null;

  const judul = TAB.find((t) => t.id === tab).nama;
  const butuhBackup = perluBackup(p, jumlahTrx);

  // Jangan tampilkan isi aplikasi sebelum diketahui ada PIN atau tidak (hindari kilasan data).
  if (pin === undefined) return null;
  if (terkunci) return <Kunci panjang={pin.panjang} onBuka={() => setTerbuka(true)} />;

  return (
    <>
      <div class="app-shell">
        <header class="kepala">
          <h1>{tab === 'kasir' ? 'KSATRIA POS' : judul}</h1>
          {offline && <span class="pil pil-abu">Offline</span>}
        </header>

        {perluMuat && (
          <div class="spanduk">
            <span>Versi baru tersedia.</span>
            <button class="btn btn-kecil" onClick={muatUlang}>
              Muat ulang
            </button>
          </div>
        )}

        <main class="konten">
          {tab === 'kasir' && (
            <Kasir
              cart={cart}
              tambah={tambah}
              ubah={ubah}
              hapus={hapus}
              onSelesai={selesai}
              notif={notif}
              keStok={() => setTab('stok')}
            />
          )}
          {tab === 'stok' && <Stok p={p} notif={notif} />}
          {tab === 'order' && <Order notif={notif} onNota={setStruk} fokus={orderFokus} bersihFokus={() => setOrderFokus(null)} />}
          {tab === 'riwayat' && (
            <Riwayat
              notif={notif}
              onBuka={setStruk}
              onBukaOrder={(id) => {
                setOrderFokus(id);
                setTab('order');
              }}
            />
          )}
          {tab === 'menu' && <Menu p={p} jumlahTransaksi={jumlahTrx} notif={notif} pasang={pasang} pin={pin} kunciSekarang={() => setTerbuka(false)} dataBerganti={() => setCart([])} />}
        </main>

        <nav class="nav" aria-label="Menu utama">
          {TAB.map((t) => (
            <button
              key={t.id}
              class={tab === t.id ? 'nav-aktif' : ''}
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              aria-label={t.id === 'menu' && butuhBackup ? 'Menu, perlu backup' : t.nama}
            >
              <span class="nav-ikon">
                {t.ikon}
                {t.id === 'menu' && butuhBackup && <i class="titik" aria-hidden="true" />}
              </span>
              {t.nama}
            </button>
          ))}
        </nav>

        {struk && <StrukModal trx={struk} p={p} onTutup={() => setStruk(null)} />}
        {toast && (
          <div class={`toast toast-${toast.jenis}`} role="status">
            {toast.teks}
          </div>
        )}
      </div>

      {struk && (
        <div class="area-cetak">
          <StrukView trx={struk} p={p} />
        </div>
      )}
    </>
  );
}
