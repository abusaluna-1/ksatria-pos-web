import { useEffect } from 'preact/hooks';

let terbuka = 0; // jumlah modal yang sedang terbuka (agar scroll latar terkunci dengan benar)

export default function Modal({ judul, onTutup, children, aksi }) {
  useEffect(() => {
    const tombol = (e) => e.key === 'Escape' && onTutup();
    document.addEventListener('keydown', tombol);
    terbuka += 1;
    document.body.classList.add('modal-buka');
    return () => {
      document.removeEventListener('keydown', tombol);
      terbuka -= 1;
      if (terbuka <= 0) document.body.classList.remove('modal-buka');
    };
  }, []);

  return (
    <div class="lapisan" onClick={(e) => e.target === e.currentTarget && onTutup()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={judul}>
        <div class="sheet-kepala">
          <h2>{judul}</h2>
          <button type="button" class="ikon-btn" onClick={onTutup} aria-label="Tutup">
            ✕
          </button>
        </div>
        <div class="sheet-isi">{children}</div>
        {aksi && <div class="sheet-aksi">{aksi}</div>}
      </div>
    </div>
  );
}
