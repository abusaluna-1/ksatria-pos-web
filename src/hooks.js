import { useEffect, useState } from 'preact/hooks';
import { liveQuery } from 'dexie';
import { getPengaturan, DEFAULT_PENGATURAN } from './db.js';

/** Data yang otomatis diperbarui saat isi database berubah. */
export function useLive(querier, deps = [], awal = undefined) {
  const [nilai, setNilai] = useState(awal);
  useEffect(() => {
    const langganan = liveQuery(querier).subscribe({
      next: setNilai,
      error: (e) => console.error('liveQuery gagal', e),
    });
    return () => langganan.unsubscribe();
  }, deps);
  return nilai;
}

export function usePengaturan() {
  return useLive(() => getPengaturan(), [], DEFAULT_PENGATURAN);
}
