import type { Copy } from './copy';
import { Eyebrow, SectionTitle } from './ui';

// Placeholder until there is enough real data: no sample names or figures are shown as if they were real
export function Community({ t }: { t: Copy }) {
  return (
    <section id="community" className="lp-section">
      <div className="lp-container">
        <Eyebrow>{t.community.tag}</Eyebrow>
        <SectionTitle className="lp-community__title">{t.community.title}</SectionTitle>
        <p className="lp-community__body">{t.community.body}</p>

        <div className="lp-board lp-board--soon">
          <span className="lp-board__context">{t.community.soonChip}</span>
          <p className="lp-board__soon-title">{t.community.soonTitle}</p>
          <p className="lp-board__soon-body">{t.community.soonBody}</p>
        </div>
      </div>
    </section>
  );
}
