import { useId, useState } from 'react';
import type { Copy } from './copy';
import { Eyebrow, SectionTitle } from './ui';

export function Faq({ t }: { t: Copy }) {
  const [open, setOpen] = useState(0);
  const baseId = useId();

  return (
    <section id="faq" className="lp-section">
      <div className="lp-container lp-faq">
        <div>
          <Eyebrow>FAQ</Eyebrow>
          <SectionTitle className="lp-faq__title">{t.faq.title}</SectionTitle>
          <p className="lp-faq__body">{t.faq.body}</p>
        </div>
        <div className="lp-faq__items">
          {t.faq.items.map((f, i) => {
            const isOpen = open === i;
            const panelId = `${baseId}-faq-${i}`;
            return (
              <div key={f.q} className={`lp-faq__item ${isOpen ? 'is-open' : ''}`}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpen(isOpen ? -1 : i)}
                  className="lp-faq__q"
                >
                  <span>{f.q}</span>
                  <span aria-hidden="true" className="lp-faq__toggle">
                    {isOpen ? '−' : '+'}
                  </span>
                </button>
                {isOpen && (
                  <p id={panelId} className="lp-faq__a">
                    {f.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
