import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { Loader2, RefreshCw, Smartphone, Unplug } from 'lucide-react';
import { getDeviceId } from '../lib/device';
import {
  createPairing,
  currentTenantId,
  isCompanionAvailable,
  listActivePairings,
  revokePairing,
  type ActivePairing,
  type CreatedPairing,
} from '../lib/companion/pairing';
import './companion.css';

const formatMoment = (value: string | null): string => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

/**
 * Configurações → Telemóvel: gera o QR de pareamento e lista os telemóveis
 * ligados à conta. O telemóvel usa a mesma conta e executa no desktop.
 */
export default function CompanionPanel() {
  const available = isCompanionAvailable();
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState<CreatedPairing | null>(null);
  const [qrImage, setQrImage] = useState('');
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState('');
  const [remaining, setRemaining] = useState(0);
  const [pairings, setPairings] = useState<ActivePairing[]>([]);
  const [listError, setListError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [revokingId, setRevokingId] = useState('');

  const refresh = useCallback(async () => {
    if (!available) return;
    setRefreshing(true);
    try {
      setPairings(await listActivePairings());
      setListError('');
    } catch (error) {
      setListError(error instanceof Error ? error.message : 'Não foi possível listar os telemóveis.');
    } finally {
      setRefreshing(false);
    }
  }, [available]);

  useEffect(() => {
    void refresh();
    if (!available) return;
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(timer);
  }, [refresh, available]);

  // Contagem decrescente do código mostrado no QR.
  useEffect(() => {
    if (!qr) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((Date.parse(qr.expiresAt) - Date.now()) / 1000));
      setRemaining(left);
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [qr]);

  // Ao fechar a janela, o código deixa de ser mostrado (pode expirar sozinho).
  useEffect(() => {
    if (open) return;
    setQr(null);
    setQrImage('');
    setQrError('');
    setRemaining(0);
  }, [open]);

  const generate = useCallback(async () => {
    setQrLoading(true);
    setQrError('');
    try {
      const tenantId = currentTenantId();
      if (!tenantId) throw new Error('Sessão sem empresa ativa. Volte a iniciar sessão.');
      const created = await createPairing(tenantId, getDeviceId());
      const image = await QRCode.toDataURL(created.url, {
        width: 340,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
      setQr(created);
      setQrImage(image);
      setOpen(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível gerar o QR.';
      setQrError(message);
      toast.error(message);
    } finally {
      setQrLoading(false);
    }
  }, []);

  const disconnect = useCallback(
    async (pairId: string) => {
      setRevokingId(pairId);
      try {
        const revoked = await revokePairing(pairId);
        if (revoked) toast.success('Telemóvel desligado.');
        else toast.info('O telemóvel já não estava ligado.');
        await refresh();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Não foi possível desligar o telemóvel.',
        );
      } finally {
        setRevokingId('');
      }
    },
    [refresh],
  );

  const expired = remaining <= 0;

  return (
    <section className="card" aria-labelledby="set-telemovel-title">
      <div className="sec-head">
        <span className="sec-ico tint-brand" aria-hidden="true">
          <Smartphone className="ic" />
        </span>
        <div>
          <h2 className="sec-title" id="set-telemovel-title">
            Telemóvel
          </h2>
          <p className="sec-sub">
            Use o microfone do telemóvel para falar com o Assistente Kima; a resposta e a ação
            acontecem neste computador.
          </p>
        </div>
      </div>

      <div className="card-body">
        {!available ? (
          <p className="foot-note">
            Disponível apenas com a conta online (Supabase) configurada nesta instalação.
          </p>
        ) : (
          <>
            <p className="foot-note" style={{ marginBottom: 10 }}>
              No telemóvel, abra o Kima RH e inicie sessão com a <strong>mesma conta</strong> deste
              computador. Depois leia o QR abaixo com a câmara.
            </p>
            <div className="logo-acts">
              <button
                type="button"
                className="btn-line sm"
                onClick={() => void generate()}
                disabled={qrLoading}
              >
                {qrLoading ? (
                  <>
                    <Loader2 size={14} className="cmp-spin" aria-hidden="true" /> A gerar QR…
                  </>
                ) : (
                  'Mostrar QR para ligar telemóvel'
                )}
              </button>
              <button
                type="button"
                className="btn-line sm"
                onClick={() => void refresh()}
                disabled={refreshing}
              >
                <RefreshCw size={14} aria-hidden="true" /> Atualizar lista
              </button>
            </div>
            {qrError && !open ? <p className="cmp-note">{qrError}</p> : null}

            <div className="cmp-devices" aria-live="polite">
              <h3 className="cmp-devices-title">Telemóveis ligados</h3>
              {listError ? (
                <p className="cmp-note">{listError}</p>
              ) : pairings.length === 0 ? (
                <p className="foot-note">Nenhum telemóvel ligado a esta conta.</p>
              ) : (
                <ul className="cmp-device-list">
                  {pairings.map((pairing, index) => (
                    <li key={pairing.id} className="cmp-device">
                      <div className="cmp-device-info">
                        <strong>Telemóvel {index + 1}</strong>
                        <span>
                          Último uso: {formatMoment(pairing.lastSeenAt ?? pairing.createdAt)} ·
                          válido até {formatMoment(pairing.expiresAt)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn-line sm danger"
                        onClick={() => void disconnect(pairing.id)}
                        disabled={revokingId === pairing.id}
                      >
                        <Unplug size={14} aria-hidden="true" /> Desligar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>

      {open && qr ? (
        <div
          className="cmp-overlay"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="cmp-dialog" role="dialog" aria-modal="true" aria-labelledby="cmp-dialog-title">
            <div className="cmp-dialog-head">
              <h3 id="cmp-dialog-title">Ligar telemóvel</h3>
              <button
                type="button"
                className="cmp-link"
                onClick={() => setOpen(false)}
                aria-label="Fechar"
              >
                Fechar
              </button>
            </div>
            <ol className="cmp-steps">
              <li>No telemóvel, abra o Kima RH e entre com a mesma conta.</li>
              <li>Aponte a câmara do telemóvel ao QR abaixo.</li>
              <li>No telemóvel, toque em “Falar” e diga o pedido.</li>
            </ol>
            {expired ? (
              <div className="cmp-qr-expired" role="alert">
                <p>Código expirado.</p>
                <button
                  type="button"
                  className="btn-line sm"
                  onClick={() => void generate()}
                  disabled={qrLoading}
                >
                  Gerar novo código
                </button>
              </div>
            ) : (
              <>
                <div className="cmp-qr-box">
                  <img src={qrImage} alt="QR para ligar o telemóvel" width={280} height={280} />
                </div>
                <p className="cmp-qr-count" role="status">
                  Válido durante {Math.floor(remaining / 60)}:
                  {String(remaining % 60).padStart(2, '0')} min · uso único
                </p>
              </>
            )}
            <p className="cmp-qr-url" title={qr.url}>
              {qr.url}
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
