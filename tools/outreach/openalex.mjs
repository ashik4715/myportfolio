// Finds likely principal investigators from recent papers in OpenAlex.
// Field names follow https://help.openalex.org/data/works/attributes/ (Dec 2026).
const API = 'https://api.openalex.org';

export const DEFAULT_QUERY =
  '"3D reconstruction" OR "RGB-D" OR "point cloud" OR SLAM OR "depth estimation" OR Kinect';

export class UpstreamError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function get(path, params, apiKey) {
  const url = `${API}${path}?${new URLSearchParams(params)}`;
  const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
    if (res.ok) return res.json();
    const body = await res.json().catch(() => ({}));
    const wait = Number(res.headers.get('retry-after')) || 2;
    // Short waits are temporary throttling; long ones mean the daily budget is gone.
    if (res.status === 429 && attempt < 3 && wait <= 45) {
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    throw new UpstreamError(`OpenAlex ${res.status}: ${body.message || res.statusText}`, res.status);
  }
}

export const shortId = (url) => String(url || '').split('/').pop();

export function abstractText(index) {
  if (!index) return '';
  const words = [];
  for (const [word, positions] of Object.entries(index)) for (const p of positions) words[p] = word;
  return words.filter(Boolean).join(' ');
}

export function toPaper(work) {
  const oa = work.best_oa_location || {};
  const arxiv = shortId(work.ids?.arxiv).replace(/v\d+$/, '');
  return {
    id: shortId(work.id),
    title: work.title || 'Untitled',
    year: work.publication_year,
    date: work.publication_date,
    doi: (work.doi || '').replace('https://doi.org/', ''),
    arxiv,
    abstract: abstractText(work.abstract_inverted_index),
    // Older arXiv records can lack a pdf_url; the arXiv id gives a stable one.
    pdfUrl: oa.pdf_url || (arxiv ? `https://arxiv.org/pdf/${arxiv}` : ''),
    pageUrl: oa.landing_page_url || work.doi || work.id,
    topic: work.primary_topic?.display_name || '',
    funders: (work.funders || []).map((f) => f.display_name),
  };
}

// The last author of a paper is usually the group lead in computer science.
// That is a heuristic, so the UI asks the user to check the staff page.
export function groupByLastAuthor(works, country) {
  const found = new Map();
  for (const work of works) {
    const last = (work.authorships || []).find((a) => a.author_position === 'last');
    const id = last?.author?.id && shortId(last.author.id);
    const inst = last?.institutions?.find((i) => i.country_code === country && i.type === 'education');
    if (!id || !inst) continue;
    const entry = found.get(id) || { id, name: last.author.display_name, university: inst.display_name, country, hits: 0, matched: [] };
    entry.hits += 1;
    entry.matched.push(toPaper(work));
    found.set(id, entry);
  }
  return [...found.values()].sort((a, b) => b.hits - a.hits);
}

export async function getPaper(id, apiKey) {
  if (!/^W\d+$/.test(id || '')) throw new UpstreamError('Unknown paper. Search again.', 404);
  return toPaper(await get(`/works/${id}`, {}, apiKey));
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next;
        next += 1;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}

export async function findProfessors({ countries, query = DEFAULT_QUERY, fromYear, perCountry = 12, apiKey }) {
  const perCountryLists = await mapLimit(countries, 3, async (country) => {
    const data = await get('/works', {
      'search.title_and_abstract': query,
      filter: `institutions.country_code:${country},from_publication_date:${fromYear}-01-01`,
      per_page: '100',
    }, apiKey);
    return groupByLastAuthor(data.results, country).slice(0, perCountry);
  });

  const byId = new Map();
  for (const p of perCountryLists.flat()) if (!byId.has(p.id)) byId.set(p.id, p);
  const ids = [...byId.keys()];
  if (!ids.length) return [];

  const authors = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const data = await get('/authors', { filter: `openalex:${ids.slice(i, i + 100).join('|')}`, per_page: '100' }, apiKey);
    for (const a of data.results) authors.set(shortId(a.id), a);
  }

  // Fewer than 15 works is almost always a student or postdoc.
  const likely = ids.filter((id) => (authors.get(id)?.works_count || 0) >= 15);
  return mapLimit(likely, 5, async (id) => {
    const a = authors.get(id);
    const recent = await get('/works', {
      filter: `author.id:${id},from_publication_date:${fromYear}-01-01`,
      sort: 'publication_date:desc',
      per_page: '10',
    }, apiKey);
    // The papers that matched the search plus the ten newest. The caller scores
    // them and keeps the closest three.
    const { matched, ...person } = byId.get(id);
    const papers = [...new Map([...matched, ...recent.results.map(toPaper)].map((p) => [p.id, p])).values()];
    return {
      ...person,
      orcid: a.orcid || '',
      profileUrl: a.id,
      hIndex: a.summary_stats?.h_index ?? null,
      worksCount: a.works_count,
      papers,
      funders: [...new Set(papers.flatMap((p) => p.funders))].slice(0, 6),
    };
  });
}
