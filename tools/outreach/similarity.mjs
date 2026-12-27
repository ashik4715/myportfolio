// Scores papers with SPECTER2 embeddings served by Semantic Scholar (free).
//
// Raw SPECTER2 cosine is compressed. Measured against the 2019 Kinect paper on
// 27 Dec 2026: KinectFusion 0.925, MG-SLAM 0.851, 3D Gaussian Splatting 0.830,
// but also PPO 0.787, AlphaFold 0.785, ViT 0.767, BERT 0.738, GPT-3 0.721.
// A raw ">= 0.80" cut therefore separates very little, so the UI shows a
// rescaled 0-100 topic fit: 0 at unrelated work, 100 at KinectFusion's level.
const FLOOR = 0.785;
const CEILING = 0.925;
const API = 'https://api.semanticscholar.org/graph/v1/paper/batch?fields=embedding.specter_v2';

export function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function topicFit(cos) {
  return Math.round(Math.min(1, Math.max(0, (cos - FLOOR) / (CEILING - FLOOR))) * 100);
}

export function s2Id({ doi, arxiv }) {
  const fromDoi = /^10\.48550\/arxiv\.(.+)$/i.exec(doi || '');
  if (arxiv || fromDoi) return `ARXIV:${arxiv || fromDoi[1]}`;
  return doi ? `DOI:${doi}` : null;
}

export async function fetchEmbeddings(ids, apiKey) {
  const vectors = new Map();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const rows = await postBatch(chunk, apiKey);
    rows.forEach((row, j) => row?.embedding?.vector && vectors.set(chunk[j], row.embedding.vector));
  }
  return vectors;
}

async function postBatch(ids, apiKey) {
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(apiKey ? { 'x-api-key': apiKey } : {}) },
      body: JSON.stringify({ ids }),
      signal: AbortSignal.timeout(30000),
    });
    if (res.ok) return res.json();
    // The keyless pool is shared worldwide and often answers 429 for a moment.
    if (res.status !== 429 || attempt >= 9) throw new Error(`Semantic Scholar ${res.status}`);
    await new Promise((r) => setTimeout(r, 4000));
  }
}

// Keeps the three papers closest to the seeds and scores the professor on them.
export function scoreProfessor(professor, seedVectors, vectors) {
  const papers = professor.papers.map((p) => {
    const v = vectors.get(s2Id(p));
    if (!v || !seedVectors.length) return { ...p, fit: null };
    const cos = Math.max(...seedVectors.map((s) => cosine(s, v)));
    return { ...p, cosine: Number(cos.toFixed(3)), fit: topicFit(cos) };
  });
  papers.sort((a, b) => (b.cosine ?? -1) - (a.cosine ?? -1));
  papers.length = Math.min(papers.length, 3);
  const scored = papers.filter((p) => p.fit !== null);
  const mean = scored.length ? scored.reduce((sum, p) => sum + p.cosine, 0) / scored.length : null;
  return { ...professor, papers, fit: mean === null ? null : topicFit(mean), scoredPapers: scored.length };
}
