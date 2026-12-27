import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { abstractText, findProfessors, groupByLastAuthor, toPaper } from './openalex.mjs';
import { draftEmail, profileForPrompt } from './llm.mjs';
import { matches } from './nim.mjs';
import { checkQuote } from './pdf.mjs';
import { checkPdf, handle } from './api.mjs';
import { s2Id, scoreProfessor, topicFit } from './similarity.mjs';

const author = (id, position, country = 'CA', type = 'education') => ({
  author_position: position,
  author: { id: `https://openalex.org/${id}`, display_name: id },
  institutions: [{ display_name: 'Uni', country_code: country, type }],
});
const work = (id, authorships) => ({
  id: `https://openalex.org/${id}`, title: id, doi: `https://doi.org/10.1/${id}`, authorships,
  abstract_inverted_index: { depth: [1], Dense: [0] }, best_oa_location: { pdf_url: 'https://x.org/a.pdf' },
  funders: [{ display_name: 'NSERC' }],
});

test('only last authors at a university in the country count', () => {
  const works = [
    work('W1', [author('A1', 'first'), author('A2', 'last')]),
    work('W2', [author('A2', 'last')]),
    work('W3', [author('A3', 'last', 'US')]),
    work('W4', [author('A4', 'last', 'CA', 'company')]),
    work('W5', [{ author_position: 'last', author: { id: null }, institutions: [] }]),
  ];
  assert.deepEqual(groupByLastAuthor(works, 'CA').map((p) => [p.id, p.hits]), [['A2', 2]]);
});

test('papers are normalised', () => {
  assert.equal(abstractText({ depth: [1], Dense: [0] }), 'Dense depth');
  assert.equal(toPaper({ id: 'https://openalex.org/W1' }).pdfUrl, '');
  assert.equal(toPaper({ id: 'W1', ids: { arxiv: 'https://arxiv.org/abs/2405.20031v2' } }).pdfUrl, 'https://arxiv.org/pdf/2405.20031');
});

test('findProfessors joins search, author and recent works', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    calls.push(u);
    assert.equal(init.headers.Authorization, 'Bearer k');
    const filter = u.searchParams.get('filter');
    let results;
    if (u.pathname === '/authors') results = [
      { id: 'https://openalex.org/A2', works_count: 90, summary_stats: { h_index: 20 } },
      { id: 'https://openalex.org/A9', works_count: 3, summary_stats: { h_index: 1 } },
    ];
    else if (filter.startsWith('author.id:A2')) results = ['R1', 'R2', 'R3', 'R4'].map((id) => work(id, []));
    else results = [work('W1', [author('A2', 'last')]), work('W2', [author('A9', 'last')])];
    return Response.json({ results });
  };
  const found = await findProfessors({ countries: ['CA'], fromYear: 2023, apiKey: 'k' });
  assert.equal(found.length, 1);
  assert.equal(found[0].hIndex, 20);
  assert.deepEqual(found[0].papers.map((p) => p.id), ['W1', 'R1', 'R2', 'R3', 'R4']);
  assert.equal('matched' in found[0], false);
  assert.deepEqual(found[0].funders, ['NSERC']);
  assert.equal(calls.length, 3);
});

test('topic fit separates related from unrelated work', () => {
  assert.equal(topicFit(0.785), 0);
  assert.equal(topicFit(0.925), 100);
  assert.ok(topicFit(0.851) > 40);
  assert.equal(s2Id({ doi: '10.48550/arXiv.2405.20031' }), 'ARXIV:2405.20031');
  const papers = [{ doi: '10.1/a' }, { doi: '10.1/b' }];
  const scored = scoreProfessor({ papers }, [[1, 0]], new Map([['DOI:10.1/a', [1, 0]]]));
  assert.equal(scored.fit, 100);
  assert.equal(scored.papers[1].fit, null);
  const many = Array.from({ length: 5 }, (_, i) => ({ doi: `10.1/${i}` }));
  const near = new Map(many.map((p, i) => [s2Id(p), [i, 1]]));
  assert.deepEqual(scoreProfessor({ papers: many }, [[1, 0]], near).papers.map((p) => p.doi), ['10.1/4', '10.1/3', '10.1/2']);
});

test('the prompt profile leaves out GPA and unconfirmed jobs', async () => {
  const profile = JSON.parse(await readFile(new URL('../../src/data/masterProfile.json', import.meta.url), 'utf8'));
  assert.doesNotMatch(JSON.stringify(profileForPrompt(profile)), /2\.76|Indetechs|_todo/);
});

test('non-PDF downloads are rejected', () => {
  assert.throws(() => checkPdf(Buffer.from('<html>')), /not a PDF/);
  assert.ok(checkPdf(Buffer.from('%PDF-1.7')));
});

const ask = (hosted, { origin = 'http://localhost:3000', password, method = 'GET', action = 'health' } = {}) =>
  handle(new Request(`https://api.test/api/${action}`, {
    method,
    headers: { ...(origin && { Origin: origin }), ...(password !== undefined && { Authorization: `Bearer ${encodeURIComponent(password)}` }) },
  }), { hosted });

test('other websites cannot call the API', async () => {
  assert.equal((await ask(false, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await ask(false, { origin: '' })).status, 403);
  assert.equal((await ask(false, { origin: 'https://ashik4715.github.io' })).status, 403);
  assert.equal((await ask(false)).status, 200);
  assert.equal((await ask(false, { action: 'constructor' })).status, 404);
});

test('the hosted API needs a strong password', async (t) => {
  const before = process.env.OUTREACH_PASSWORD;
  t.after(() => { if (before === undefined) delete process.env.OUTREACH_PASSWORD; else process.env.OUTREACH_PASSWORD = before; });
  const origin = 'https://ashik4715.github.io';
  delete process.env.OUTREACH_PASSWORD;
  assert.equal((await ask(true, { origin, password: '' })).status, 503);
  process.env.OUTREACH_PASSWORD = 'short123!';
  assert.equal((await ask(true, { origin, password: 'short123!' })).status, 503);
  process.env.OUTREACH_PASSWORD = 'নদী-lathi-megh-42';
  assert.equal((await ask(true, { origin })).status, 401);
  assert.equal((await ask(true, { origin, password: 'wrong' })).status, 401);
  for (const action of ['search', 'analyze', 'draft']) assert.equal((await ask(true, { origin, method: 'POST', action })).status, 401);
  assert.equal((await ask(true, { origin, password: process.env.OUTREACH_PASSWORD })).status, 200);
  const preflight = await ask(true, { origin, method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/);
});

test('Claude calls stream a schema-bound request and reject refusals', async (t) => {
  const real = globalThis.fetch;
  process.env.OUTREACH_LLM = 'claude';
  process.env.ANTHROPIC_API_KEY ||= 'test-key';
  t.after(() => { globalThis.fetch = real; delete process.env.OUTREACH_LLM; });
  let stop = 'end_turn';
  let sent;
  globalThis.fetch = async (_url, init) => {
    sent = JSON.parse(init.body);
    const events = [
      { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: sent.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '{"subject":"S","body":"B"}' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } },
      { type: 'message_stop' },
    ];
    return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
  };
  const profile = JSON.parse(await readFile(new URL('../../src/data/masterProfile.json', import.meta.url), 'utf8'));
  const input = { professor: { name: 'P' }, paper: { title: 'T' }, facts: {}, profile };
  assert.deepEqual(await draftEmail(input), { subject: 'S', body: 'B' });
  assert.equal(sent.model, 'claude-opus-5-6');
  assert.equal(sent.output_config.format.type, 'json_schema');
  stop = 'refusal';
  await assert.rejects(draftEmail(input), /refusal/);
});

test('quotes are checked against the page text', () => {
  const pages = ['Our system re-\nconstructs indoor scenes.', 'It fails when the scene con', 'tains moving people.'];
  const check = (quote) => { const { page, verified } = checkQuote({ quote, page: 9 }, pages); return [page, verified]; };
  assert.deepEqual(check('Our system reconstructs indoor scenes'), [1, true]);
  assert.deepEqual(check('It fails when the scene contains moving people.'), [2, true]);
  assert.deepEqual(check('It works in every possible scene.'), [9, false]);
});

test('NIM replies are validated and used when only that key is set', async (t) => {
  const schema = { type: 'object', required: ['a'], properties: { a: { type: 'array', items: { type: 'string', enum: ['x'] } } } };
  assert.ok(matches(schema, { a: ['x'] }));
  assert.ok(!matches(schema, { a: ['y'] }));
  assert.ok(!matches(schema, {}));

  const real = globalThis.fetch;
  process.env.OUTREACH_LLM = 'nim';
  t.after(() => { globalThis.fetch = real; delete process.env.OUTREACH_LLM; });
  let content = '```json\n{"subject":"S","body":"B"}\n```';
  globalThis.fetch = async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] });
  const profile = JSON.parse(await readFile(new URL('../../src/data/masterProfile.json', import.meta.url), 'utf8'));
  const input = { professor: { name: 'P' }, paper: { title: 'T' }, facts: {}, profile };
  assert.deepEqual(await draftEmail(input), { subject: 'S', body: 'B' });
  content = '{"subject":"S"}';
  await assert.rejects(draftEmail(input), /incomplete/);
});
