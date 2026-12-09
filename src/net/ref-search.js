// البحث عن مراجع مرشّحة لجملة تحتاج دعمًا (0.29.0) — Crossref وPubMed مباشرة من المتصفح.
// البند 8 من عقد النزاهة: المرجع يأتي من سجل حقيقي فقط (لا من النموذج)، ويُعرض بحالتين منفصلتين:
// «موجود في السجل وبياناته منه» و«هل يدعم الجملة؟ تقييم مبدئي يحتاج تحققك». لا شيء يدخل بلا موافقة.
// ما يُرسل: كلمات البحث وحدها (مأخوذة من الجملة)، لا المخطوطة.
import { DOMParser } from '@xmldom/xmldom';

export const REF_SOURCES = { crossref: 'Crossref (api.crossref.org)', pubmed: 'PubMed (eutils.ncbi.nlm.nih.gov)' };
const CROSSREF = 'https://api.crossref.org/works';
const EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const TIMEOUT_MS = 12000;
const ABSTRACT_MAX = 1500;

const stripTags = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

async function get(url, fetchImpl, accept = 'application/json') {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const r = await fetchImpl(url, { headers: { Accept: accept }, ...(ctrl ? { signal: ctrl.signal } : {}) });
    if (!r.ok) return { error: `http_${r.status}` };
    return { res: r };
  } catch (e) { return { error: e?.name === 'AbortError' ? 'timeout' : 'network' }; } finally { if (timer) clearTimeout(timer); }
}

export async function crossrefSearch(query, { fetchImpl = fetch, rows = 4 } = {}) {
  const url = `${CROSSREF}?query.bibliographic=${encodeURIComponent(query)}&rows=${rows}&filter=type:journal-article&select=DOI,title,author,issued,container-title,abstract`;
  const { res, error } = await get(url, fetchImpl);
  if (error) return { status: 'unreachable', error, items: [] };
  let data; try { data = await res.json(); } catch { return { status: 'unreachable', error: 'bad_json', items: [] }; }
  const items = (data?.message?.items || []).map((m) => {
    const parts = m.issued?.['date-parts']?.[0];
    return {
      source: 'crossref', doi: String(m.DOI || '').toLowerCase() || null, pmid: null,
      title: stripTags(Array.isArray(m.title) ? m.title[0] : m.title), journal: Array.isArray(m['container-title']) ? m['container-title'][0] || null : m['container-title'] || null,
      year: Array.isArray(parts) && parts[0] ? Number(parts[0]) : null,
      authors: (m.author || []).map((a) => [a.family, (a.given || '').split(/[\s-]+/).map((x) => x[0]).join('')].filter(Boolean).join(' ')).filter(Boolean),
      abstract: m.abstract ? stripTags(m.abstract).replace(/^abstract\s*/i, '').slice(0, ABSTRACT_MAX) : null,
    };
  }).filter((x) => x.title && x.doi);
  return { status: 'ok', items };
}

const txt = (el, tag) => { const n = el.getElementsByTagName(tag)[0]; return n ? stripTags(n.textContent) : null; };

export async function pubmedSearch(query, { fetchImpl = fetch, rows = 4 } = {}) {
  const s = await get(`${EUTILS}/esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=${rows}&term=${encodeURIComponent(query)}`, fetchImpl);
  if (s.error) return { status: 'unreachable', error: s.error, items: [] };
  let ids; try { ids = (await s.res.json())?.esearchresult?.idlist || []; } catch { return { status: 'unreachable', error: 'bad_json', items: [] }; }
  if (!ids.length) return { status: 'ok', items: [] };
  const f = await get(`${EUTILS}/efetch.fcgi?db=pubmed&retmode=xml&id=${ids.map(encodeURIComponent).join(',')}`, fetchImpl, 'application/xml');
  if (f.error) return { status: 'unreachable', error: f.error, items: [] };
  let doc; try { doc = new DOMParser().parseFromString(await f.res.text(), 'text/xml'); } catch { return { status: 'unreachable', error: 'bad_xml', items: [] }; }
  const items = [];
  const arts = doc.getElementsByTagName('PubmedArticle');
  for (let i = 0; i < arts.length; i++) {
    const a = arts[i];
    const ids2 = a.getElementsByTagName('ArticleId');
    let doi = null; for (let k = 0; k < ids2.length; k++) if (ids2[k].getAttribute('IdType') === 'doi') doi = stripTags(ids2[k].textContent).toLowerCase();
    const absEls = a.getElementsByTagName('AbstractText'); const abs = [];
    for (let k = 0; k < absEls.length; k++) abs.push(stripTags(absEls[k].textContent));
    const auth = a.getElementsByTagName('Author'); const authors = [];
    for (let k = 0; k < auth.length; k++) { const ln = txt(auth[k], 'LastName'); const ini = txt(auth[k], 'Initials'); if (ln) authors.push([ln, ini].filter(Boolean).join(' ')); }
    const pd = a.getElementsByTagName('PubDate')[0];
    const year = pd ? Number(txt(pd, 'Year') || (txt(pd, 'MedlineDate') || '').slice(0, 4)) || null : null;
    const title = txt(a, 'ArticleTitle');
    if (!title) continue;
    items.push({ source: 'pubmed', pmid: txt(a, 'PMID'), doi, title, journal: txt(a, 'Title') || txt(a, 'ISOAbbreviation'), year, authors, abstract: abs.join(' ').slice(0, ABSTRACT_MAX) || null });
  }
  return { status: 'ok', items };
}

/** يدمج نتائج المصدرين بلا تكرار (DOI أولًا، ثم PMID) ويعطي كل مرشّح معرّفًا ثابتًا C1..Cn. */
export function mergeCandidates(lists, max = 5) {
  const out = []; const seen = new Map();
  const rounds = Math.max(...lists.map((l) => l.length), 0);
  for (let i = 0; i < rounds; i++) for (const l of lists) {
    const c = l[i]; if (!c) continue;
    const key = c.doi ? `doi:${c.doi}` : `pmid:${c.pmid}`;
    if (seen.has(key)) { const prev = seen.get(key); prev.sources = [...new Set([...prev.sources, c.source])]; prev.pmid = prev.pmid || c.pmid; prev.abstract = prev.abstract || c.abstract; continue; }
    if (out.length >= max) continue;
    const item = { ...c, sources: [c.source] }; delete item.source;
    seen.set(key, item); out.push(item);
  }
  return out.map((c, i) => ({ cid: `C${i + 1}`, ...c }));
}

export async function searchReferences(query, { fetchImpl = fetch, max = 5 } = {}) {
  const [cr, pm] = await Promise.all([crossrefSearch(query, { fetchImpl }), pubmedSearch(query, { fetchImpl })]);
  return {
    query, retrievedAt: new Date().toISOString(),
    sources: [{ id: 'crossref', name: REF_SOURCES.crossref, status: cr.status, error: cr.error || null, n: cr.items.length }, { id: 'pubmed', name: REF_SOURCES.pubmed, status: pm.status, error: pm.error || null, n: pm.items.length }],
    candidates: mergeCandidates([pm.items, cr.items], max),
  };
}

/** صيغة فانكوفر مختصرة من بيانات السجل نفسه (لا تُكمَّل من الذاكرة). */
export function vancouver(c) {
  const a = c.authors || [];
  const authors = a.length > 6 ? `${a.slice(0, 6).join(', ')}, et al.` : a.length ? `${a.join(', ')}.` : '';
  return [authors, c.title ? `${c.title.replace(/\.$/, '')}.` : '', c.journal ? `${c.journal}.` : '', c.year ? `${c.year}.` : '', c.doi ? `doi:${c.doi}` : c.pmid ? `PMID: ${c.pmid}` : ''].filter(Boolean).join(' ');
}
