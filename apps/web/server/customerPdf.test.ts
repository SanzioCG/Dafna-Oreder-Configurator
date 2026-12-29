// @vitest-environment node
import { FAMILY_MODELS, defaultParams } from '@dafna/engine';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { assemblyPath, handleAssembly, modelUrl } from './assemblyLink';
import { MemoryLeadStore } from './memory';
import type { LeadRecord } from './types';

const ID = 'DFN-261229-AB12';
async function customerPdf(templateId: string, lang: string) {
  const store = new MemoryLeadStore();
  const template = FAMILY_MODELS.find((m) => m.templateId === templateId)!;
  await store.append({
    id: ID,
    lang,
    templateId,
    paramsJson: JSON.stringify(defaultParams(template)),
  } as LeadRecord);
  const res = await handleAssembly(new Request(`http://x${assemblyPath(ID, 's')}&doc=customer`), {
    store,
    secret: 's',
    siteOrigin: 'https://site.test',
  });
  expect(res.status, templateId).toBe(200);
  return PDFDocument.load(await res.arrayBuffer());
}
const links = (doc: PDFDocument) =>
  doc
    .getPages()
    .flatMap((p) =>
      (p.node.lookupMaybe(PDFName.of('Annots'), PDFArray)?.asArray() ?? []).map((ref) =>
        doc.context
          .lookup(ref, PDFDict)
          .lookup(PDFName.of('A'), PDFDict)
          .lookup(PDFName.of('URI'), PDFString)
          .asString(),
      ),
    );

describe("ADR-053: the customer's document", () => {
  it.each(FAMILY_MODELS.map((m) => m.templateId))('%s: A4 pages, the 3D link once', async (id) => {
    for (const lang of ['uz', 'ru']) {
      const doc = await customerPdf(id, lang);
      // a desk with nothing inside fits on one page
      expect(doc.getPageCount()).toBe(/^(modest-desk|tinario)/.test(id) ? 1 : 2);
      for (const p of doc.getPages()) expect(p.getHeight()).toBeGreaterThan(p.getWidth());
      expect(links(doc)).toEqual([modelUrl(ID, 's', 'https://site.test')]);
    }
  });
});
