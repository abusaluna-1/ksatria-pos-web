import { ribuan, angka } from '../format.js';

/** Kolom angka dengan titik ribuan otomatis (150000 tampil "150.000"). */
export default function InputRupiah({ nilai, onUbah, awalan = 'Rp', ...sisa }) {
  return (
    <div class="input-rp">
      {awalan && <span class="input-rp-awalan">{awalan}</span>}
      <input
        {...sisa}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={ribuan(nilai)}
        onInput={(e) => onUbah(angka(e.currentTarget.value))}
      />
    </div>
  );
}
