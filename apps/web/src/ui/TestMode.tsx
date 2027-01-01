import { useEffect, useState } from 'react';
import { leaveTestMode, onSample, type SampleMessage, type SampleProduct } from '../lead/sample';
import { Button, IconButton } from './Button';
import { QrCode } from './QrCode';
import { CloseIcon } from './icons';

/**
 * ADR-052: the strip that says this tab saves nothing, and after sending, what the sales chat
 * would have got. Staff only, so in Uzbek like the rest of /manager.
 */
export function TestMode() {
  const [messages, setMessages] = useState<SampleMessage[]>([]);
  const [signedOut, setSignedOut] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.sinov = '1';
    return () => {
      delete document.documentElement.dataset.sinov;
    };
  }, []);
  useEffect(
    () =>
      onSample((sent) => {
        setSignedOut(sent === null);
        setMessages(sent ?? []);
      }),
    [],
  );
  return (
    <>
      <div className="test-strip" role="status" data-testid="test-strip">
        <span>
          <strong>Sinov rejimi:</strong>{' '}
          {signedOut ? (
            <>
              avval{' '}
              <a href="/manager" target="_blank" rel="noreferrer">
                /manager
              </a>
              ’da tizimga kiring
            </>
          ) : (
            'hech narsa saqlanmaydi'
          )}
        </span>
        <button type="button" onClick={leaveTestMode}>
          Chiqish
        </button>
      </div>
      {messages.length > 0 && (
        <div className="modal-backdrop test-backdrop">
          <div
            className="test-result"
            role="dialog"
            aria-modal="true"
            aria-labelledby="test-title"
            data-testid="test-result"
          >
            <div className="test-head">
              <h2 id="test-title">Guruhga shu borgan bo‘lardi</h2>
              <IconButton label="Yopish" icon={<CloseIcon />} onClick={() => setMessages([])} />
            </div>
            <p className="muted">Bu sinov: bazaga yozilmadi, Telegramga yuborilmadi.</p>
            {messages.map((m) => (
              <Message key={m.id} message={m} />
            ))}
            <Button variant="primary" large wide onClick={() => setMessages([])}>
              Yopish
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

function Message({ message: { text, pictures, products } }: { message: SampleMessage }) {
  // the message's small HTML (b, a) as plain text: nothing of it is put into the page as markup
  const plain = new DOMParser().parseFromString(text, 'text/html').body.textContent ?? '';
  return (
    <section className="test-message">
      {pictures.map((src, i) => (
        <img key={i} src={src} alt={`Rasm ${i + 1}`} data-testid="test-picture" />
      ))}
      <pre>{plain}</pre>
      {products.map((p) => (
        <Product key={p.id} product={p} named={products.length > 1} />
      ))}
    </section>
  );
}

function Product({
  product: { name, pdf, modelUrl },
  named,
}: {
  product: SampleProduct;
  named: boolean;
}) {
  const [pdfUrl, setPdfUrl] = useState<string>();
  useEffect(() => {
    if (!pdf) return;
    const bytes = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    setPdfUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pdf]);
  return (
    <div className="test-message">
      {named && <strong>{name}</strong>}
      {pdfUrl ? (
        <a
          className="btn btn-secondary btn-wide"
          href={pdfUrl}
          target="_blank"
          rel="noreferrer"
          data-testid="test-pdf"
        >
          Chizmani ochish (PDF)
        </a>
      ) : (
        <p role="alert">Chizma yaratilmadi.</p>
      )}
      {modelUrl ? (
        <div className="test-model">
          <QrCode value={modelUrl} label="3D model" />
          <p>
            <a href={modelUrl} target="_blank" rel="noreferrer" data-testid="test-model">
              3D modelni ochish
            </a>
            <span className="muted">
              Manzil: {new URL(modelUrl).host}. Sinov havolasi 1 kun ishlaydi.
            </span>
          </p>
        </div>
      ) : (
        <p role="alert">QR yo‘q: serverda sayt manzili sozlanmagan.</p>
      )}
    </div>
  );
}
