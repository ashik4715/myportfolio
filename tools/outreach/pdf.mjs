import { extractText, getDocumentProxy } from 'unpdf';

export async function pdfPages(base64) {
  const pdf = await getDocumentProxy(new Uint8Array(Buffer.from(base64, 'base64')));
  const { text } = await extractText(pdf, { mergePages: false });
  return text;
}

// PDF text differs from what a reader sees in spacing, ligatures and
// line-break hyphens, so compare letters and digits only.
const normalise = (s) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// Marks whether a quote really is in the paper and corrects its page number.
export function checkQuote(fact, pages) {
  const quote = normalise(fact.quote);
  if (quote.length < 15) return { ...fact, verified: false };
  const texts = pages.map(normalise);
  const index = texts.findIndex((t) => t.includes(quote));
  if (index >= 0) return { ...fact, page: index + 1, verified: true };
  // A sentence can run over a page break.
  const across = texts.findIndex((t, i) => i + 1 < texts.length && (t + texts[i + 1]).includes(quote));
  return across >= 0 ? { ...fact, page: across + 1, verified: true } : { ...fact, verified: false };
}
