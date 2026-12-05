/** Unduh teks sebagai file (backup, CSV). */
export function unduh(nama, isi, mime = 'text/plain') {
  const blob = new Blob([isi], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nama;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const bacaTeks = (file) =>
  new Promise((ok, gagal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => gagal(new Error('File tidak bisa dibaca'));
    r.readAsText(file);
  });
