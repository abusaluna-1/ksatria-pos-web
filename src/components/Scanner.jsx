import { useEffect, useRef, useState } from 'preact/hooks';
import Modal from './Modal.jsx';

export const bisaScan = () =>
  typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

/** Scan barcode lewat kamera (BarcodeDetector). Bila tidak didukung, tersedia ketik manual. */
export default function Scanner({ onHasil, onTutup }) {
  const videoRef = useRef(null);
  const [pesan, setPesan] = useState('');
  const [manual, setManual] = useState('');

  useEffect(() => {
    if (!bisaScan()) {
      setPesan('Scan kamera belum didukung di browser ini. Ketik barcode manual, atau pakai scanner USB/Bluetooth.');
      return;
    }
    let henti = false;
    let aliran;
    let timer;
    (async () => {
      try {
        aliran = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (henti) {
          aliran.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        video.srcObject = aliran;
        await video.play();
        const detektor = new window.BarcodeDetector();
        const putar = async () => {
          if (henti) return;
          try {
            const hasil = await detektor.detect(video);
            if (hasil.length) {
              henti = true;
              onHasil(hasil[0].rawValue);
              return;
            }
          } catch {
            /* frame belum siap, coba lagi */
          }
          timer = setTimeout(putar, 250);
        };
        putar();
      } catch {
        setPesan('Kamera tidak bisa dibuka. Izinkan akses kamera di browser, lalu coba lagi.');
      }
    })();
    return () => {
      henti = true;
      clearTimeout(timer);
      aliran?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const kirimManual = (e) => {
    e.preventDefault();
    if (manual.trim()) onHasil(manual.trim());
  };

  return (
    <Modal judul="Scan barcode" onTutup={onTutup}>
      {!pesan && (
        <div class="pemindai">
          <video ref={videoRef} playsInline muted />
          <div class="pemindai-garis" />
        </div>
      )}
      {pesan && <p class="info">{pesan}</p>}
      <form onSubmit={kirimManual} class="baris-form">
        <input
          type="text"
          inputMode="numeric"
          placeholder="Atau ketik barcode"
          value={manual}
          onInput={(e) => setManual(e.currentTarget.value)}
        />
        <button class="btn" type="submit">
          Pakai
        </button>
      </form>
    </Modal>
  );
}
