import { useEffect, useMemo, useState } from 'react';
import { PDFDownloadLink, PDFViewer } from '@react-pdf/renderer';
import profile from '../../data/masterProfile.json';
import { useTheme } from '../../context/ThemeContext';
import CvDocument from './CvDocument';
import { SLOT, lintEmail, signature } from './emailLint';
import { SAMPLE } from './sampleData';
import { cvFileName, lastName, tailorProfile } from './tailor';

// The public site talks to the Vercel function, which needs a password.
// `npm start` talks to the local server, which does not.
const HOSTED = process.env.NODE_ENV === 'development' ? '' : process.env.REACT_APP_OUTREACH_API;
const API = `${HOSTED || 'http://127.0.0.1:8787'}/api`;
const STORE = 'outreach-v1';
const RESULT = 'outreach-result-v1';
const PASSWORD = 'outreach-password';
const MAX_HOSTED_UPLOAD = 3.2 * 1024 * 1024; // Vercel accepts 4.5 MB bodies, base64 adds a third
const COUNTRIES = { CA: 'Canada', GB: 'UK', IE: 'Ireland', AU: 'Australia', NZ: 'New Zealand', DE: 'Germany', NL: 'Netherlands', SE: 'Sweden' };

async function call(path, body) {
  const password = sessionStorage.getItem(PASSWORD);
  const res = await fetch(`${API}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      // Encoded because headers cannot carry Bangla or other non-Latin letters.
      ...(HOSTED && password && { Authorization: `Bearer ${encodeURIComponent(password)}` }),
    },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}

const readStore = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch {
    return fallback;
  }
};

const toBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.onerror = () => reject(new Error('Could not read that file.'));
  reader.readAsDataURL(file);
});

const useStyles = () => {
  const { isDark } = useTheme();
  return {
    text: isDark ? 'text-white' : 'text-gray-900',
    muted: isDark ? 'text-gray-400' : 'text-gray-600',
    card: isDark ? 'bg-portavia-gray border-white/10' : 'bg-white border-gray-200',
    input: `w-full rounded-lg border px-3 py-2 text-sm ${isDark ? 'bg-portavia-dark border-white/15 text-white' : 'bg-gray-50 border-gray-300 text-gray-900'}`,
    pill: (on) => `px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
      on ? 'bg-portavia-green text-black' : isDark ? 'bg-portavia-gray text-white hover:bg-white/20' : 'bg-gray-100 text-gray-900 hover:bg-gray-200'}`,
    primary: 'px-4 py-2 rounded-full text-sm font-semibold bg-portavia-green text-black hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed',
    link: `underline underline-offset-2 ${isDark ? 'text-portavia-green' : 'text-green-800'}`,
    warn: isDark ? 'text-amber-300' : 'text-amber-800',
    selected: 'ring-2 ring-portavia-green',
  };
};

const OutreachPanel = () => {
  const c = useStyles();
  const [server, setServer] = useState(null); // null: checking, false: offline
  const [locked, setLocked] = useState(false);
  const [result, setResult] = useState(() => readStore(RESULT, null));
  const [query, setQuery] = useState('');
  const [countries, setCountries] = useState(['CA', 'GB', 'IE', 'AU', 'NZ']);
  const [shown, setShown] = useState('all');
  const [minFit, setMinFit] = useState(30);
  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(() => readStore(STORE, {})); // per professor: { facts, paperId, subject, body, sentAt }

  const connect = () => call('health').then((h) => {
    setServer(h);
    setQuery(h.defaultQuery);
    setLocked(false);
    setError('');
  }).catch((e) => {
    // Without a status the API could not be reached at all.
    setServer(false);
    setLocked(Boolean(HOSTED && e.status));
    if (e.status && !(e.status === 401 && !sessionStorage.getItem(PASSWORD))) setError(e.message);
  });

  useEffect(() => { connect(); }, []);

  useEffect(() => localStorage.setItem(STORE, JSON.stringify(saved)), [saved]);

  const update = (id, patch) => setSaved((all) => ({ ...all, [id]: { ...all[id], ...patch } }));

  const search = async () => {
    setBusy(true);
    setError('');
    try {
      const found = await call('search', { countries, query });
      setResult(found);
      localStorage.setItem(RESULT, JSON.stringify(found));
      setShown('all');
      setSelectedId(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const professors = (result?.professors || []).filter(
    (p) => (shown === 'all' || p.country === shown) && (p.fit === null || p.fit >= minFit)
  );
  const selected = professors.find((p) => p.id === selectedId);
  const tabs = ['all', ...new Set((result?.professors || []).map((p) => p.country))];

  if (locked) {
    return (
      <form className="max-w-sm w-full mx-auto px-4 py-12 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          sessionStorage.setItem(PASSWORD, new FormData(e.currentTarget).get('password'));
          connect();
        }}>
        <label className={`block text-sm ${c.muted}`} htmlFor="outreach-password">Password</label>
        <input id="outreach-password" name="password" type="password" autoComplete="current-password" required className={c.input} />
        <button type="submit" className={c.primary}>Open</button>
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
      </form>
    );
  }

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-12">
      <section className={`rounded-2xl border p-5 mb-6 ${c.card}`}>
        <div className="flex flex-wrap gap-2 mb-4">
          {Object.entries(COUNTRIES).map(([code, name]) => (
            <button key={code} type="button" aria-pressed={countries.includes(code)} className={c.pill(countries.includes(code))}
              onClick={() => setCountries((list) => (list.includes(code) ? list.filter((x) => x !== code) : [...list, code]))}>
              {name}
            </button>
          ))}
        </div>
        <label className={`block text-sm mb-1 ${c.muted}`} htmlFor="outreach-query">Topics (OpenAlex search, OR between phrases)</label>
        <div className="flex flex-col sm:flex-row gap-3">
          <input id="outreach-query" className={c.input} value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className={`${c.primary} whitespace-nowrap`} disabled={busy || !server || !countries.length} onClick={search}>
            {busy ? 'Searching…' : 'Find professors'}
          </button>
        </div>
        {server === false && (
          <p className={`text-sm mt-3 ${c.warn}`}>
            {HOSTED ? 'The outreach API could not be reached. Reload to try again, or' : <>The local API is not running. Start it with <code>npm run outreach</code> and reload, or</>}{' '}
            <button type="button" className={c.link} onClick={() => { setResult(SAMPLE); setShown('all'); }}>load sample data</button>.
          </p>
        )}
        {server && !server.openAlexKey && (
          <p className={`text-sm mt-3 ${c.warn}`}>OPENALEX_API_KEY is not set. Searches share a small free budget and may be refused.</p>
        )}
        {busy && <p role="status" className={`text-sm mt-3 ${c.muted}`}>Searching OpenAlex and scoring papers. This can take a minute or two when the free services are busy.</p>}
        {error && <p role="alert" className="text-sm mt-3 text-red-500">{error}</p>}
        {result?.warning && <p className={`text-sm mt-3 ${c.warn}`}>{result.warning}</p>}
        {result?.sample && <p className={`text-sm mt-3 font-semibold ${c.warn}`}>Sample data: these people and papers are invented.</p>}
      </section>

      {result && (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            {tabs.map((t) => (
              <button key={t} type="button" className={c.pill(shown === t)} onClick={() => setShown(t)}>{t === 'all' ? 'All' : COUNTRIES[t]}</button>
            ))}
            <label className={`text-sm flex items-center gap-2 sm:ml-auto ${c.muted}`}>
              Topic fit at least {minFit}
              <input type="range" min="0" max="100" step="5" value={minFit} onChange={(e) => setMinFit(Number(e.target.value))} />
            </label>
          </div>
          <div className="grid lg:grid-cols-5 gap-6 items-start">
            <ul className="lg:col-span-2 space-y-3">
              {professors.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setSelectedId(p.id)}
                    className={`w-full text-left rounded-xl border p-4 ${c.card} ${p.id === selectedId ? c.selected : ''}`}>
                    <span className="flex justify-between gap-3">
                      <span className={`font-semibold ${c.text}`}>{p.name}</span>
                      <span className={`text-sm font-semibold whitespace-nowrap ${c.text}`}>{p.fit === null ? 'Not scored' : `Fit ${p.fit}`}</span>
                    </span>
                    <span className={`block text-sm ${c.muted}`}>{p.university}, {COUNTRIES[p.country]}</span>
                    <span className={`block text-sm mt-1 ${c.muted}`}>
                      h-index {p.hIndex ?? 'n/a'}, {p.worksCount} works{saved[p.id]?.sentAt ? `, sent ${new Date(saved[p.id].sentAt).toLocaleDateString()}` : ''}
                    </span>
                    <span className={`block text-xs mt-2 ${c.muted}`}>{[...new Set(p.papers.map((x) => x.topic).filter(Boolean))].join(' · ')}</span>
                  </button>
                </li>
              ))}
              {!professors.length && <li className={`text-sm ${c.muted}`}>Nobody passes these filters. Lower the topic fit or search more countries.</li>}
            </ul>
            <div className="lg:col-span-3">
              {selected
                ? <Detail key={selected.id} professor={selected} state={saved[selected.id] || {}} update={(patch) => update(selected.id, patch)} canUseAi={Boolean(server) && !result.sample} model={server?.model} />
                : <p className={`text-sm ${c.muted}`}>Select a professor to read their papers, draft an email and export a CV.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

const Detail = ({ professor, state, update, canUseAi, model }) => {
  const c = useStyles();
  const [tab, setTab] = useState('papers');
  const staffSearch = `https://www.google.com/search?q=${encodeURIComponent(`${professor.name} ${professor.university} professor email`)}`;
  return (
    <section className={`rounded-2xl border p-5 ${c.card}`}>
      <h2 className={`text-xl font-bold ${c.text}`}>{professor.name}</h2>
      <p className={`text-sm ${c.muted}`}>{professor.university}</p>
      <p className={`text-sm mt-2 ${c.muted}`}>
        Found as last author on recent papers, which usually means group lead.{' '}
        <a className={c.link} href={staffSearch} target="_blank" rel="noopener noreferrer">Check the staff page</a> for their post, email and openings.
        {professor.profileUrl && <> <a className={c.link} href={professor.profileUrl} target="_blank" rel="noopener noreferrer">OpenAlex profile</a></>}
      </p>
      {professor.worksCount > 500 && (
        <p className={`text-sm mt-2 ${c.warn}`}>
          {professor.worksCount} works is unusually many. OpenAlex may have merged several people with this name, so check that the papers are theirs.
        </p>
      )}
      <p className={`text-sm mt-2 ${c.muted}`}>
        Funders on recent papers: {professor.funders.length ? professor.funders.join(', ') : 'none recorded'}. This does not show whether they can fund a master's student.
      </p>
      <div className="flex gap-2 my-4">
        {[['papers', 'Papers'], ['email', 'Email'], ['cv', 'CV']].map(([id, label]) => (
          <button key={id} type="button" className={c.pill(tab === id)} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'papers' && <Papers professor={professor} state={state} update={update} canUseAi={canUseAi} model={model} onDrafted={() => setTab('email')} />}
      {tab === 'email' && <Email professor={professor} state={state} update={update} />}
      {tab === 'cv' && <Cv professor={professor} />}
    </section>
  );
};

const Papers = ({ professor, state, update, canUseAi, model, onDrafted }) => {
  const c = useStyles();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const run = async (label, work) => {
    setBusy(label);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  const analyze = (paper, file) => run(paper.id, async () => {
    if (HOSTED && file?.size > MAX_HOSTED_UPLOAD) throw new Error('Uploads here are limited to 3 MB. Run the tool on your computer for larger PDFs.');
    const facts = await call('analyze', { paper: { id: paper.id, arxiv: paper.arxiv }, pdfBase64: file ? await toBase64(file) : undefined });
    update({ facts, paperId: paper.id });
  });

  const draft = () => run('draft', async () => {
    if (state.body && !window.confirm('Replace your current draft?')) return;
    const paper = professor.papers.find((p) => p.id === state.paperId);
    if (!paper) throw new Error('These notes are for a paper no longer listed. Analyze one of the papers above.');
    const { subject, body } = await call('draft', {
      professor: { name: professor.name, university: professor.university },
      paper: { title: paper.title, year: paper.year },
      facts: state.facts,
    });
    update({ subject, body: `${body.trim()}\n\n${signature(profile)}` });
    onDrafted();
  });

  const { facts } = state;
  return (
    <div className="space-y-4">
      {professor.papers.map((p) => (
        <article key={p.id} className="border-t border-gray-500/30 pt-4">
          <h3 className={`font-semibold ${c.text}`}>{p.title}</h3>
          <p className={`text-sm ${c.muted}`}>{p.year}{p.fit !== null && `, topic fit ${p.fit}`}</p>
          <div className="flex flex-wrap items-center gap-4 mt-2 text-sm">
            {p.pdfUrl && <a className={c.link} href={p.pdfUrl} target="_blank" rel="noopener noreferrer">Read PDF</a>}
            {p.pageUrl && <a className={c.link} href={p.pageUrl} target="_blank" rel="noopener noreferrer">Paper page</a>}
            {canUseAi && (
              <>
                {p.pdfUrl && <button type="button" className={c.link} disabled={Boolean(busy)} onClick={() => analyze(p)}>Analyze</button>}
                <label className={`${c.link} cursor-pointer`}>
                  Upload PDF
                  <input type="file" accept="application/pdf" className="sr-only" disabled={Boolean(busy)}
                    onChange={(e) => { if (e.target.files[0]) analyze(p, e.target.files[0]); e.target.value = ''; }} />
                </label>
              </>
            )}
            {busy === p.id && <span className={c.muted}>Reading the paper with {model}, about a minute…</span>}
          </div>
        </article>
      ))}
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
      {facts && (
        <div className={`border-t border-gray-500/30 pt-4 text-sm space-y-3 ${c.text}`}>
          <h3 className="font-semibold">Notes on: {professor.papers.find((p) => p.id === state.paperId)?.title || 'an earlier paper'}</h3>
          <Fact label="Method" fact={facts.method} />
          {facts.limitations.map((l) => <Fact key={l.quote} label="Limitation" fact={l} />)}
          {!facts.limitations.length && <p>The authors state no limitations.</p>}
          <p><b>Connection to your work ({facts.connection.strength}):</b> {facts.connection.explanation}</p>
          <p className={c.muted}>Quotes are checked against the PDF text. The summaries are not, so read those passages yourself.</p>
          <button type="button" className={c.primary} disabled={Boolean(busy) || !canUseAi} onClick={draft}>{busy === 'draft' ? 'Drafting, can take 2 minutes…' : 'Draft email'}</button>
        </div>
      )}
    </div>
  );
};

const Fact = ({ label, fact }) => {
  const c = useStyles();
  return (
    <p>
      <b>{label}:</b> {fact.summary} <i>“{fact.quote}” (p. {fact.page})</i>
      {fact.verified === false && <span className={`block font-semibold ${c.warn}`}>This quote was not found in the PDF text. Do not use it until you find it yourself.</span>}
    </p>
  );
};

const Email = ({ professor, state, update }) => {
  const c = useStyles();
  const [notice, setNotice] = useState('');
  const body = state.body || '';
  const { words, warnings, blocked } = lintEmail(body);
  const start = () => update({ subject: '', body: `Dear Professor ${lastName(professor.name)},\n\n${SLOT}\n\n${signature(profile)}` });

  if (!body) {
    return (
      <p className={`text-sm ${c.muted}`}>
        No draft yet. Analyze a paper to get one, or <button type="button" className={c.link} onClick={start}>write it yourself</button>.
      </p>
    );
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body);
      setNotice('Copied.');
    } catch {
      setNotice('The browser blocked copying. Select the text and copy it.');
    }
  };
  return (
    <div className="space-y-3">
      <input aria-label="Subject" placeholder="Subject" className={c.input} value={state.subject || ''} onChange={(e) => update({ subject: e.target.value })} />
      <textarea aria-label="Email body" rows={18} className={`${c.input} leading-relaxed`} value={body}
        onChange={(e) => { setNotice(''); update({ body: e.target.value }); }} />
      <p className={`text-sm ${c.muted}`}>{words} words including signature</p>
      {warnings.map((w) => <p key={w} className={`text-sm ${c.warn}`}>{w}</p>)}
      {blocked && <p className={`text-sm font-semibold ${c.warn}`}>Replace {SLOT} with one sentence of your own about the paper to unlock copying.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={c.primary} disabled={blocked} onClick={copy}>Copy email</button>
        <button type="button" className={c.pill(Boolean(state.sentAt))} disabled={blocked && !state.sentAt}
          onClick={() => update({ sentAt: state.sentAt ? null : new Date().toISOString() })}>
          {state.sentAt ? `Sent ${new Date(state.sentAt).toLocaleDateString()} (undo)` : 'Mark as sent'}
        </button>
        <span role="status" className={`text-sm ${c.muted}`}>{notice}</span>
      </div>
    </div>
  );
};

const Cv = ({ professor }) => {
  const c = useStyles();
  const document = useMemo(() => <CvDocument profile={tailorProfile(profile, professor)} />, [professor]);
  return (
    <div className="space-y-3">
      <PDFDownloadLink document={document} fileName={cvFileName(professor)} className={`inline-block ${c.primary}`}>
        {({ loading }) => (loading ? 'Preparing…' : 'Export tailored CV (.pdf)')}
      </PDFDownloadLink>
      <PDFViewer className="w-full h-[640px] border-0 rounded-lg" showToolbar={false}>{document}</PDFViewer>
    </div>
  );
};

export default OutreachPanel;
