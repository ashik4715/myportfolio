// Local-only API for the outreach panel. It holds the API keys, so it listens
// on 127.0.0.1 and must never be deployed. Start it with: npm run outreach
import http from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { findProfessors, DEFAULT_QUERY, UpstreamError } from './openalex.mjs';
import { fetchEmbeddings, s2Id, scoreProfessor } from './similarity.mjs';
import { describeError, draftEmail, extractFacts } from './claude.mjs';

const PORT = Number(process.env.OUTREACH_PORT) || 8787;
const ORIGINS = new Set(['http://localhost:3000', 'http://127.0.0.1:3000']);
const COUNTRIES = new Set(['CA', 'GB', 'IE', 'DE', 'NL', 'SE', 'AU', 'NZ']);
const CACHE = new URL('./.cache/last-search.json', import.meta.url);
const PROFILE = new URL('../../src/data/masterProfile.json', import.meta.url);
const MAX_PDF = 22 * 1024 * 1024; // base64 grows by a third; the API limit is 32 MB

const loadProfile = async () => JSON.parse(await readFile(PROFILE, 'utf8'));
const loadCache = async () => {
  try {
    return JSON.parse(await readFile(CACHE, 'utf8'));
  } catch {
    return null;
  }
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32 * 1024 * 1024) throw new HttpError(413, 'File too large (22 MB limit).');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString() || '{}');
  } catch {
    throw new HttpError(400, 'Invalid JSON body.');
  }
}

async function downloadPdf(url) {
  const hint = 'Download it in your browser and use "Upload PDF" instead.';
  if (!/^https?:\/\//.test(url || '')) throw new HttpError(422, `No open-access PDF link for this paper. ${hint}`);
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) }).catch(() => null);
  if (!res?.ok) throw new HttpError(422, `The publisher refused the download. ${hint}`);
  return checkPdf(Buffer.from(await res.arrayBuffer()), hint);
}

export function checkPdf(buffer, hint = '') {
  if (buffer.subarray(0, 1024).indexOf('%PDF-') === -1) throw new HttpError(422, `That is not a PDF. ${hint}`.trim());
  if (buffer.length > MAX_PDF) throw new HttpError(413, 'PDF is over the 22 MB limit.');
  return buffer.toString('base64');
}

const routes = {
  'GET /api/health': async () => ({
    ok: true,
    openAlexKey: Boolean(process.env.OPENALEX_API_KEY),
    anthropicKey: Boolean(process.env.ANTHROPIC_API_KEY),
    defaultQuery: DEFAULT_QUERY,
    lastSearch: await loadCache(),
  }),

  'POST /api/search': async (body) => {
    const countries = (body.countries || []).filter((c) => COUNTRIES.has(c));
    if (!countries.length) throw new HttpError(400, 'Pick at least one country.');
    const query = String(body.query || DEFAULT_QUERY).slice(0, 500);
    const found = await findProfessors({
      countries, query, fromYear: new Date().getFullYear() - 3, apiKey: process.env.OPENALEX_API_KEY,
    });

    const profile = await loadProfile();
    const seeds = profile.publications.filter((p) => p.matchSeed).map(s2Id);
    const ids = [...new Set([...seeds, ...found.flatMap((p) => p.papers.map(s2Id))].filter(Boolean))];
    let warning = '';
    let vectors = new Map();
    try {
      vectors = await fetchEmbeddings(ids, process.env.S2_API_KEY);
    } catch (error) {
      warning = `Topic fit could not be computed (${error.message}). Search again later to score the list.`;
    }
    const seedVectors = seeds.map((id) => vectors.get(id)).filter(Boolean);
    const professors = found
      .map((p) => scoreProfessor(p, seedVectors, vectors))
      .sort((a, b) => (b.fit ?? -1) - (a.fit ?? -1));

    const result = { searchedAt: new Date().toISOString(), query, countries, warning, professors };
    await mkdir(new URL('.', CACHE), { recursive: true });
    await writeFile(CACHE, JSON.stringify(result));
    return result;
  },

  // The PDF address comes from the saved search, never from the request.
  'POST /api/analyze': async (body) => {
    const { paper } = await lookUp(body);
    const pdfBase64 = body.pdfBase64
      ? checkPdf(Buffer.from(body.pdfBase64, 'base64'))
      : await downloadPdf(paper.pdfUrl);
    return extractFacts({ pdfBase64, profile: await loadProfile() });
  },

  'POST /api/draft': async (body) => {
    const { professor, paper } = await lookUp(body);
    if (!body.facts) throw new HttpError(400, 'Analyze the paper first.');
    return draftEmail({ professor, paper, facts: body.facts, profile: await loadProfile() });
  },
};

async function lookUp({ professorId, paperId }) {
  const professor = (await loadCache())?.professors.find((p) => p.id === professorId);
  const paper = professor?.papers.find((p) => p.id === paperId);
  if (!paper) throw new HttpError(404, 'Paper not in the last search. Search again.');
  return { professor, paper };
}

export const server = http.createServer(async (req, res) => {
  const { origin } = req.headers;
  const send = (status, data) => {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      Vary: 'Origin',
      ...(ORIGINS.has(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type' } : {}),
    });
    res.end(status === 204 ? undefined : JSON.stringify(data));
  };
  // Other websites open in the same browser must not be able to spend API credit.
  if (!ORIGINS.has(origin)) return send(403, { error: 'Open the panel at http://localhost:3000.' });
  if (req.method === 'OPTIONS') return send(204);
  const handler = routes[`${req.method} ${req.url}`];
  if (!handler) return send(404, { error: 'Not found' });
  try {
    return send(200, await handler(req.method === 'POST' ? await readBody(req) : {}));
  } catch (error) {
    if (!(error instanceof HttpError)) console.error(error);
    const status = error instanceof HttpError ? error.status : 502;
    let message = error instanceof HttpError || error instanceof UpstreamError ? error.message : describeError(error);
    if (error instanceof UpstreamError && error.status === 429 && !process.env.OPENALEX_API_KEY) {
      message += ' Add a free OPENALEX_API_KEY to .env.local (https://openalex.org/settings/api).';
    }
    return send(status, { error: message });
  }
});

if (import.meta.main) {
  server.listen(PORT, '127.0.0.1', () => console.log(`Outreach API on http://127.0.0.1:${PORT}`));
}
