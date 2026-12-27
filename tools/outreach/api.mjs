// The outreach API, shared by the local server and the Vercel function.
// It keeps no state: the browser stores results and drafts.
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { DEFAULT_QUERY, UpstreamError, findProfessors, getPaper } from './openalex.mjs';
import { fetchEmbeddings, s2Id, scoreProfessor } from './similarity.mjs';
import { describeError, draftEmail, extractFacts, modelName } from './llm.mjs';

const LOCAL = ['http://localhost:3000', 'http://127.0.0.1:3000'];
const PUBLIC = 'https://ashik4715.github.io';
const COUNTRIES = new Set(['CA', 'GB', 'IE', 'DE', 'NL', 'SE', 'AU', 'NZ']);
const PROFILE = new URL('../../src/data/masterProfile.json', import.meta.url);
const MAX_PDF = 60 * 1024 * 1024;
const MIN_PASSWORD = 14;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const loadProfile = async () => JSON.parse(await readFile(PROFILE, 'utf8'));
const digest = (value) => createHash('sha256').update(value).digest();

// Anyone can reach the hosted API, so it refuses to run without a strong password.
function checkPassword(request) {
  const expected = process.env.OUTREACH_PASSWORD || '';
  if (expected.length < MIN_PASSWORD) {
    throw new HttpError(503, `Set OUTREACH_PASSWORD (at least ${MIN_PASSWORD} characters) in the Vercel project, then redeploy.`);
  }
  const given = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!timingSafeEqual(digest(given), digest(encodeURIComponent(expected)))) throw new HttpError(401, 'Wrong password.');
}

export function checkPdf(buffer, hint = '') {
  if (buffer.subarray(0, 1024).indexOf('%PDF-') === -1) throw new HttpError(422, `That is not a PDF. ${hint}`.trim());
  if (buffer.length > MAX_PDF) throw new HttpError(413, 'PDF is over the 60 MB limit.');
  return buffer.toString('base64');
}

// The request names a paper; the address always comes from arXiv or OpenAlex.
async function downloadPdf({ id, arxiv }) {
  const hint = 'Download it in your browser and use "Upload PDF" instead.';
  const url = /^\d{4}\.\d{4,5}$/.test(arxiv || '')
    ? `https://arxiv.org/pdf/${arxiv}`
    : (await getPaper(id, process.env.OPENALEX_API_KEY)).pdfUrl;
  if (!/^https?:\/\//.test(url || '')) throw new HttpError(422, `No open-access PDF link for this paper. ${hint}`);
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) }).catch(() => null);
  if (!res?.ok) throw new HttpError(422, `The publisher refused the download. ${hint}`);
  return checkPdf(Buffer.from(await res.arrayBuffer()), hint);
}

const routes = {
  'GET health': async () => ({
    openAlexKey: Boolean(process.env.OPENALEX_API_KEY),
    model: modelName(),
    defaultQuery: DEFAULT_QUERY,
  }),

  'POST search': async (body) => {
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
    return { searchedAt: new Date().toISOString(), warning, professors };
  },

  'POST analyze': async (body) => {
    const pdfBase64 = body.pdfBase64
      ? checkPdf(Buffer.from(body.pdfBase64, 'base64'))
      : await downloadPdf(body.paper || {});
    return extractFacts({ pdfBase64, profile: await loadProfile() });
  },

  'POST draft': async ({ professor, paper, facts }) => {
    if (!professor?.name || !paper?.title || !facts) throw new HttpError(400, 'Analyze the paper first.');
    return draftEmail({ professor, paper, facts, profile: await loadProfile() });
  },
};

export async function handle(request, { hosted }) {
  const origin = request.headers.get('origin');
  const allowed = hosted ? [PUBLIC, ...LOCAL] : LOCAL;
  const headers = { Vary: 'Origin', 'Cache-Control': 'no-store' };
  const reply = (status, data) => Response.json(data, { status, headers });

  // Other websites open in the same browser must not be able to use the API keys.
  if (!allowed.includes(origin)) return reply(403, { error: `Open the panel at ${hosted ? PUBLIC : LOCAL[0]}.` });
  headers['Access-Control-Allow-Origin'] = origin;
  if (request.method === 'OPTIONS') {
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    return new Response(null, { status: 204, headers });
  }
  try {
    if (hosted) checkPassword(request);
    const action = new URL(request.url).pathname.split('/').pop();
    const route = Object.hasOwn(routes, `${request.method} ${action}`) && routes[`${request.method} ${action}`];
    if (!route) throw new HttpError(404, 'Not found');
    const body = request.method === 'POST' ? await request.json().catch(() => null) : {};
    if (!body) throw new HttpError(400, 'Invalid JSON body.');
    return reply(200, await route(body));
  } catch (error) {
    if (error instanceof HttpError) return reply(error.status, { error: error.message });
    console.error(error);
    let message = error instanceof UpstreamError ? error.message : describeError(error);
    if (error instanceof UpstreamError && error.status === 429 && !process.env.OPENALEX_API_KEY) {
      message += ' Add a free OPENALEX_API_KEY (https://openalex.org/settings/api).';
    }
    return reply(502, { error: message });
  }
}
