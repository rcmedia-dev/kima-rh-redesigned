import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { MdIcon } from './portalUi';
import { ANDROID_ONLY_QR_MESSAGE, isAndroidDevice } from '../lib/platform';

interface QrScannerProps {
  onResult: (text: string) => void;
  onClose: () => void;
}

/**
 * Leitor de QR pela câmara do telemóvel.
 *
 * Usa getUserMedia + jsQR para descodificar os fotogramas localmente; nenhuma
 * imagem sai do dispositivo. O componente fecha a câmara ao sair do ecrã.
 */
export function QrScanner({ onResult, onClose }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const androidOnly = !isAndroidDevice();

  const [error, setError] = useState('');
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    if (androidOnly) return;
    let cancelled = false;
    let frame = 0;
    let stream: MediaStream | null = null;

    const stop = () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
    };

    const scan = () => {
      if (cancelled) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        const { videoWidth, videoHeight } = video;

        if (videoWidth > 0 && videoHeight > 0) {
          canvas.width = videoWidth;
          canvas.height = videoHeight;

          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (context) {
            context.drawImage(video, 0, 0, videoWidth, videoHeight);
            const image = context.getImageData(0, 0, videoWidth, videoHeight);
            const code = jsQR(image.data, image.width, image.height, {
              inversionAttempts: 'dontInvert',
            });

            if (code?.data) {
              stop();
              onResultRef.current(code.data);
              return;
            }
          }
        }
      }

      frame = window.requestAnimationFrame(scan);
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStarting(false);
        setError(
          'Este dispositivo não permite abrir a câmara na app. Peça ao RH para ativar o registo por biometria ou use um telemóvel com câmara.'
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        const video = videoRef.current;
        if (!video) {
          setError('Não foi possível iniciar a câmara.');
          return;
        }

        video.srcObject = stream;
        await video.play();
        if (cancelled) return;

        setStarting(false);
        frame = window.requestAnimationFrame(scan);
      } catch {
        if (cancelled) return;
        setStarting(false);
        setError(
          'Sem acesso à câmara. Autorize a câmara nas definições do telemóvel e tente novamente.'
        );
      }
    })();

    return stop;
  }, [androidOnly]);

  if (androidOnly) {
    return (
      <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-4 bg-[#0f172a] px-8 text-center text-white">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-white/10">
          <MdIcon name="fa-mobile-screen-button" className="text-[24px]" />
        </span>
        <p className="text-[16px] font-semibold">Só disponível no Android</p>
        <p className="max-w-[320px] text-[13px] leading-relaxed text-white/80">
          {ANDROID_ONLY_QR_MESSAGE}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-11 items-center justify-center rounded-ds bg-white px-[26px] text-[13px] font-semibold text-ds-brand-ink transition-[filter] hover:brightness-95"
        >
          Voltar
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0f172a] text-white">
      <div className="flex items-center gap-2.5 px-[18px] pb-2 pt-[calc(22px+env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar leitor"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-ds-sm text-white transition-colors hover:bg-white/10"
        >
          <MdIcon name="fa-xmark" className="text-[18px]" />
        </button>
        <p className="text-[15px] font-bold">Ler código QR</p>
      </div>

      <div className="relative flex-1 overflow-hidden">
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          playsInline
          muted
          autoPlay
        />
        <canvas ref={canvasRef} className="hidden" />

        {/* Moldura de leitura */}
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="relative h-[230px] w-[230px]">
            {[
              'left-0 top-0 border-l-[3px] border-t-[3px] rounded-tl-[10px]',
              'right-0 top-0 border-r-[3px] border-t-[3px] rounded-tr-[10px]',
              'bottom-0 left-0 border-b-[3px] border-l-[3px] rounded-bl-[10px]',
              'bottom-0 right-0 border-b-[3px] border-r-[3px] rounded-br-[10px]',
            ].map((corner) => (
              <span
                key={corner}
                className={`absolute h-11 w-11 border-[#a78bfa] ${corner}`}
              />
            ))}
            <span className="qr-scanline absolute left-[14px] right-[14px] h-[2px] bg-[#a78bfa] shadow-[0_0_12px_#a78bfa]" />
          </div>
        </div>

        {(starting || error) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0f172a]/80 px-8 text-center">
            {starting ? (
              <>
                <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                <p className="text-[12.5px] text-white/80">A abrir a câmara…</p>
              </>
            ) : (
              <>
                <span className="grid h-12 w-12 place-items-center rounded-full bg-white/10 text-white">
                  <MdIcon name="fa-camera" className="text-[20px]" />
                </span>
                <p className="text-[12.5px] leading-relaxed text-white/85">{error}</p>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-11 items-center justify-center rounded-ds bg-white px-[26px] text-[13px] font-semibold text-ds-brand-ink transition-[filter] hover:brightness-95"
                >
                  Voltar
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <p className="px-8 pt-3 text-center text-[11.5px] leading-relaxed text-white/65">
        Aponte a câmara para o código QR do ponto da empresa. O código é renovado
        periodicamente; se expirar, peça ao RH para gerar um novo.
      </p>
      <div className="flex justify-center px-8 pb-[calc(22px+env(safe-area-inset-bottom))] pt-4">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-11 items-center justify-center rounded-ds bg-white px-[26px] text-[13px] font-semibold text-ds-brand-ink transition-[filter] hover:brightness-95"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
