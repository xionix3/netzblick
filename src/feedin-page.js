// Einspeisung: Einspeisetarife aller Abnehmer im Vergleich, mit deiner echten Einspeisung durchgerechnet.
import { h, icon, toast, row, openSheet, closeSheet } from './ui.js';
import { loadCatalog } from './catalog.js';
import { OPERATORS } from './netzbetreiber.js';
import { http, openExternal } from './platform.js';
import { num, kwh, euro, dateNum, MONTHS_LONG, MONTHS_SHORT } from './format.js';
import { feedinRevenue, feedinPeriods, setFeedinMarket } from './feedin.js';
import { makeMarket, compareOffers, currentPrice, offerFormula, offerKindLabel, monthStart, INDEX_LABEL } from './feedin-offers.js';

const spinnerLine = (text) => h('p', { class: 'hint load-line' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', { text }));
const signedEuro = (x) => (Math.abs(x) < 0.005 ? euro(0) : `${x > 0 ? '+' : '−'}${euro(Math.abs(x))}`);
const ct = (x) => `${num(x, 2)} ct`;
const monthLabel = (key) => { const d = monthStart(key); return `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`; };
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const areaText = (areas) => (!areas ? 'ganz Österreich' : areas.map((a) => (OPERATORS.find((o) => o.id === a) || { area: a.replace(/^land:/, '') }).area).join(', '));

/** Marktwerte und Angebote laden und für die Erlösrechnung bereitstellen */
export async function loadFeedinMarket({ force = false } = {}) {
  const catalog = await loadCatalog(http, { force });
  const market = makeMarket(catalog && catalog.feedin);
  setFeedinMarket(market);
  return market;
}

/** Einspeisetarife speichern (alle Zeiträume) und neu rechnen */
export async function saveFeedinPeriods(ctx, next) {
  const s = ctx.state.settings;
  s.feedin = { periods: next.sort((a, b) => (a.from < b.from ? -1 : 1)) };
  if (!s.feedin.periods.length) delete s.feedin;
  ctx.saveSettings();
  toast('Gespeichert');
  await ctx.refreshUsage();
  ctx.renderPage();
}

/** Ein Angebot als eigenen Einspeisetarif eintragen (ab einem Tag) */
function adoptForm(ctx, offer, { item = null, index = null } = {}) {
  const s = ctx.state.settings;
  const list = [...((s.feedin && s.feedin.periods) || [])].sort((a, b) => (a.from < b.from ? -1 : 1));
  const fromIn = h('input', { class: 'input', type: 'date', value: item ? item.from : isoDay(new Date()) });
  const save = () => {
    const from = fromIn.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) { toast('Bitte ein Datum wählen.'); return; }
    const entry = { from, name: `${offer.supplier} ${offer.name}`, kind: 'offer', offer: offer.id, calc: offer.calc, ...(offer.gp ? { gp: offer.gp } : {}) };
    const rest = list.filter((x, j) => j !== index && x.from !== from);
    closeSheet();
    saveFeedinPeriods(ctx, [...rest, entry]);
  };
  return h('div', { class: 'form-sub' },
    h('label', { class: 'field' }, h('span', { text: 'Gilt ab' }), fromIn),
    h('p', { class: 'hint', text: 'Ab diesem Tag rechnet Netzblick deinen Erlös mit diesem Tarif, bis ein späterer Eintrag beginnt.' }),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn--primary', type: 'button', onclick: save }, icon('check'), item ? 'Speichern' : 'Als meinen Einspeisetarif eintragen'),
      item ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { closeSheet(); saveFeedinPeriods(ctx, list.filter((_, j) => j !== index)); } }, icon('trash'), 'Entfernen') : null));
}

/** Details eines Angebots: Formel, Bedingungen, Monate; eintragen */
export function openOfferSheet(ctx, offer, market, result = null, { item = null, index = null } = {}) {
  const cur = currentPrice(offer, market);
  const months = result && result.months ? [...result.months.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)) : [];
  const body = h('div', { class: 'offer-sheet' },
    h('p', { class: 'panel-text', text: offer.note || '' }),
    h('dl', { class: 'dl' },
      row('Preis', offerFormula(offer)),
      cur && cur.ct != null ? row(cur.key ? `Zuletzt (${monthLabel(cur.key)})` : 'Preis', `${cur.from ? 'ab ' : ''}${ct(cur.ct)} je kWh`) : null,
      row('Stromvertrag', offer.contract ? `nötig: ${offer.contract}` : 'nicht nötig'),
      row('Gebiet', areaText(offer.areas)),
      offer.maxKwp ? row('Anlagen', `bis ${num(offer.maxKwp, offer.maxKwp % 1 ? 1 : 0)} kWp`) : null,
      offer.gp ? row('Grundgebühr', `${euro(offer.gp)} im Monat`) : null,
      offer.checked ? row('Geprüft', `${dateNum(new Date(`${offer.checked}T00:00:00`))} (Preisblatt des Abnehmers)`) : null,
      offer.basis ? row('Formel aus', `${offer.basis}; bitte im Preisblatt des Abnehmers prüfen`) : null),
    months.length ? h('details', { class: 'more more--inline' }, h('summary', {}, icon('list'), 'Deine Monate mit diesem Tarif'),
      h('div', { class: 'tbl-scroll' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Monat' }), h('th', { scope: 'col', class: 'num', text: 'Eingespeist' }), h('th', { scope: 'col', class: 'num', text: 'Ø je kWh' }), h('th', { scope: 'col', class: 'num', text: 'Erlös' }))),
        h('tbody', {}, ...months.map(([k, m]) => h('tr', {},
          h('td', { text: `${MONTHS_SHORT[monthStart(k).getMonth()]} ${k.slice(0, 4)}` }),
          h('td', { class: 'num', text: kwh(m.kwh) }),
          h('td', { class: 'num', text: m.kwh > 0 ? ct((m.eur / m.kwh) * 100) : '–' }),
          h('td', { class: 'num', text: euro(m.eur) }))))))) : null,
    ctx.state.mps.some((m) => m.flows.feedin) ? adoptForm(ctx, offer, { item, index }) : null,
    offer.src || offer.web ? h('button', { class: 'link-btn', type: 'button', onclick: () => openExternal(offer.src || offer.web) }, icon('external'), offer.src ? 'Preisblatt des Abnehmers' : 'Seite des Abnehmers') : null,
    h('p', { class: 'note', text: 'Ohne Gewähr. Maßgeblich sind Vertrag und Preisblatt des Abnehmers.' }));
  openSheet(`${offer.supplier} ${offer.name}`, body);
}

/** Marktwerte der letzten 12 Monate als Tabelle */
function openMarketSheet(ctx, market) {
  const keys = new Set();
  for (const id of ['oemag', 'rmw', 'oespi']) for (const k of Object.keys((market.indices[id] || {}).values || {})) keys.add(k);
  const last = [...keys].sort().slice(-13).reverse();
  const val = (id, k) => { const v = market.indices[id] && market.indices[id].values[k]; return v == null ? '–' : id === 'oespi' ? ct(v / 10) : ct(v); };
  openSheet('Marktwerte für die Einspeisung', h('div', {},
    h('p', { class: 'panel-text', text: 'Die meisten Einspeisetarife hängen an einem dieser Werte. OeMAG-Marktpreis und Referenzmarktwert stehen erst nach dem Monat fest, der ÖSPI schon davor.' }),
    h('div', { class: 'tbl-scroll' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Monat' }), h('th', { scope: 'col', class: 'num', text: 'OeMAG' }), h('th', { scope: 'col', class: 'num', text: 'Referenzmarktwert PV' }), h('th', { scope: 'col', class: 'num', text: 'ÖSPI Base' }))),
      h('tbody', {}, ...last.map((k) => h('tr', {}, h('td', { text: `${MONTHS_SHORT[monthStart(k).getMonth()]} ${k.slice(0, 4)}` }), h('td', { class: 'num', text: val('oemag', k) }), h('td', { class: 'num', text: val('rmw', k) }), h('td', { class: 'num', text: val('oespi', k) })))))),
    h('p', { class: 'note', text: 'Cent je kWh ohne Umsatzsteuer; ÖSPI von €/MWh umgerechnet. Quellen: OeMAG, E-Control (Referenzmarktwert nach § 13 EAG), Österreichische Energieagentur (ÖSPI, Indizes 2.0).' }),
    h('div', { class: 'link-list' }, ...['oemag', 'rmw', 'oespi'].filter((id) => market.indices[id] && market.indices[id].src).map((id) =>
      h('button', { class: 'link-btn', type: 'button', onclick: () => openExternal(market.indices[id].src) }, icon('external'), INDEX_LABEL[id])))));
}

/** Einspeisewerte (Viertelstunde, wo vorhanden) aller PV-Zählpunkte zusammen, monatsweise geladen */
async function loadFeedinPoints(ctx, pv, from, to, progress) {
  const months = [];
  for (let m = new Date(from); m < to; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) months.push({ start: m, next: new Date(m.getFullYear(), m.getMonth() + 1, 1) });
  const sum = new Map();
  let fine = true;
  let done = 0;
  for (const mp of pv) {
    for (let i = 0; i < months.length; i += 3) {
      const chunk = months.slice(i, i + 3);
      const res = await Promise.all(chunk.map((m) => ctx.state.store.load(mp, 'feedin', m.start, m.next, 'original').catch(() => null)));
      chunk.forEach((m, j) => {
        const r = res[j];
        if (!r) return;
        if (!r.fine) fine = false;
        for (const p of r.points) if (p.v > 0 && p.t >= m.start && p.t < m.next) { const k = p.t.getTime(); sum.set(k, (sum.get(k) || 0) + p.v); }
      });
      done += chunk.length;
      progress(done, months.length * pv.length);
    }
  }
  const points = [...sum.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t: new Date(t), v }));
  return { points, fine };
}

/** Einspeisetarife im Vergleich (mit deiner Einspeisung) oder als Liste mit aktuellen Preisen */
export function renderFeedinCompare(ctx) {
  const { state } = ctx;
  const s = state.settings;
  const pv = state.mps.filter((m) => m.flows.feedin);
  const operator = s.operator || 'burgenland';
  const opName = (OPERATORS.find((o) => o.id === operator) || {}).area || operator;
  const prefs = s.feedinCompare || { free: false, all: false };
  // Einfache Ansicht: die besten Tarife im eigenen Netzgebiet, ohne Filter; „Alle Tarife“ klappt alles auf
  const simple = document.body.classList.contains('mode-simple');
  let expanded = !simple;
  const TOP = 5;
  const body = h('div', {}, spinnerLine('Lade die Einspeisetarife …'));
  const box = h('section', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h2', { text: 'Einspeisetarife im Vergleich' })),
    h('p', { class: 'panel-sub', text: pv.length
      ? 'Was du in den letzten 12 Monaten für deine Einspeisung bekommen hättest: jeder Tarif mit seiner Preisformel und deinen echten Viertelstundenwerten, zu den Bedingungen von heute.'
      : 'Was Abnehmer in Österreich für Strom aus deiner PV-Anlage zahlen, mit dem zuletzt bekannten Preis.' }),
    body);
  let data = null;
  const toggles = () => {
    const mk = (key, label) => h('label', { class: 'check-row' }, h('input', { type: 'checkbox', checked: prefs[key] ? true : null, onchange: (e) => { prefs[key] = e.currentTarget.checked; s.feedinCompare = { ...prefs }; ctx.saveSettings(); draw(); } }), h('span', { text: label }));
    return h('div', { class: 'filter-row' }, mk('free', 'Nur ohne Stromvertrag beim Abnehmer'), mk('all', `Auch Tarife außerhalb von ${opName}`));
  };
  const draw = () => {
    const add = (...xs) => body.append(...xs.filter(Boolean)); // append(null) schriebe „null“
    if (!data) return;
    const { market, result, own, catalogUpdated } = data;
    body.textContent = '';
    if (expanded) add(toggles());
    const keep = (r) => (expanded ? prefs.all || r.local : r.local) && (!expanded || !prefs.free || !r.offer.contract);
    const more = (n) => (!expanded && n > TOP ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { expanded = true; draw(); } }, icon('list'), `Alle Tarife anzeigen (${n})`) : null);
    if (result) {
      const all = result.rows.filter(keep);
      const rows = expanded ? all : all.slice(0, TOP);
      const mine = own && own.pricedKwh > 0 ? own : null;
      const best = all[0];
      const tr = (r) => h('tr', {},
        h('td', {},
          h('button', { class: 'cell-link', type: 'button', onclick: () => openOfferSheet(ctx, r.offer, market, r) }, h('b', { text: r.offer.supplier }), ` ${r.offer.name}`),
          h('br'),
          h('span', { class: 'win-sub', text: [
            offerKindLabel(r.offer),
            r.offer.contract ? 'mit Stromvertrag' : 'ohne Stromvertrag',
            r.local ? null : `nur ${areaText(r.offer.areas)}`,
            r.fee ? `nach Abzug von ${euro(r.fee)} Grundgebühr` : null,
            r.avg != null ? `Ø ${ct(r.avg)}` : null,
            r.estShare > 0.02 ? 'letzter Monat geschätzt' : null,
            r.spotApprox ? 'mit Tagesmitteln gerechnet' : null,
          ].filter(Boolean).join(' · ') })),
        h('td', { class: 'num', text: euro(r.net) }),
        mine ? h('td', { class: `num ${r.net > mine.revenue + 0.005 ? 'is-better' : 'is-worse'}`, text: signedEuro(r.net - mine.revenue) }) : null);
      add(
        best ? h('p', { class: 'cmp-best' }, 'Am meisten hättest du bei ', h('b', { text: `${best.offer.supplier} ${best.offer.name}` }), ` bekommen: ${euro(best.net)}${mine ? (best.net > mine.revenue + 0.5 ? `, ${euro(best.net - mine.revenue)} mehr als mit deinem Tarif` : ', dein Tarif ist schon vorne dabei') : ''}.`) : null,
        mine ? h('p', { class: 'panel-text' }, 'Dein Tarif ', h('b', { text: own.name }), ` brachte in diesem Zeitraum ${euro(own.revenue)} (${kwh(own.kwh)} eingespeist${own.revenue && own.pricedKwh ? `, Ø ${ct((own.revenue / own.pricedKwh) * 100)}` : ''}).`) : h('p', { class: 'hint', text: `Eingespeist: ${kwh(result.kwh)}. Trag oben deinen Einspeisetarif ein, dann siehst du den Unterschied zu jedem Angebot.` }),
        rows.length ? h('div', { class: 'tbl-scroll' }, h('table', { class: 'tbl tbl--tariffs' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Abnehmer und Tarif' }), h('th', { scope: 'col', class: 'num', text: '12 Monate' }), mine ? h('th', { scope: 'col', class: 'num', text: 'zu deinem' }) : null)),
          h('tbody', {}, ...rows.map(tr)))) : h('p', { class: 'empty', text: 'Mit diesen Filtern bleibt kein Tarif übrig.' }),
        more(all.length));
      const open = expanded ? result.open.filter(keep) : [];
      if (open.length) {
        add(h('details', { class: 'more more--inline' }, h('summary', {}, icon('info'), `Noch nicht vergleichbar (${open.length})`),
          h('ul', { class: 'plain-list' }, ...open.map((o) => h('li', {},
            h('button', { class: 'cell-link', type: 'button', onclick: () => openOfferSheet(ctx, o.offer, market) }, h('b', { text: o.offer.supplier }), ` ${o.offer.name}`),
            h('span', { class: 'win-sub', text: ` ${o.why}` }))))));
      }
    } else {
      // ohne Einspeisezählpunkt: aktuelle Preise
      const all = market.offers.map((o) => ({ offer: o, local: inLocal(o), cur: currentPrice(o, market) })).filter((r) => keep(r))
        .sort((a, b) => ((b.cur && b.cur.ct) ?? -1) - ((a.cur && a.cur.ct) ?? -1));
      const list = expanded ? all : all.slice(0, TOP);
      add(h('ul', { class: 'offer-list' }, ...list.map((r) => h('li', {},
        h('button', { class: 'cell-link', type: 'button', onclick: () => openOfferSheet(ctx, r.offer, market) }, h('b', { text: r.offer.supplier }), ` ${r.offer.name}`),
        h('span', { class: 'win-sub', text: ` ${r.cur && r.cur.ct != null ? `${r.cur.from ? 'ab ' : ''}${ct(r.cur.ct)}${r.cur.key ? ` (${MONTHS_SHORT[monthStart(r.cur.key).getMonth()]} ${r.cur.key.slice(0, 4)})` : ''}` : 'je nach Börsenpreis'} · ${r.offer.contract ? 'mit Stromvertrag' : 'ohne Stromvertrag'}` })))), more(all.length));
    }
    add(
      expanded ? h('div', { class: 'btn-row' },
        h('button', { class: 'link-btn', type: 'button', onclick: () => openMarketSheet(ctx, market) }, icon('chart'), 'Marktwerte der letzten Monate')) : null,
      h('p', { class: 'note', text: `Preise ohne Umsatzsteuer, so wie sie Privatpersonen ausbezahlt werden. Formeln aus den Preisblättern der Abnehmer, Marktwerte von OeMAG, E-Control und Energieagentur (Stand ${catalogUpdated ? dateNum(new Date(catalogUpdated)) : '–'}). Boni und Bindungen sind nicht eingerechnet. Ohne Gewähr.` }));
  };
  const inLocal = (o) => !o.areas || o.areas.includes(operator) || o.areas.some((a) => a.startsWith('land:') && (OPERATORS.find((x) => x.id === operator) || {}).land === a.slice(5));
  (async () => {
    const catalog = await loadCatalog(http);
    const market = makeMarket(catalog && catalog.feedin);
    setFeedinMarket(market);
    if (!market.available) { body.textContent = ''; body.append(h('p', { class: 'empty', text: 'Die Einspeisetarife sind in der Tarifliste noch nicht enthalten. Bitte später noch einmal versuchen.' })); return; }
    if (!pv.length) { data = { market, result: null, own: null, catalogUpdated: catalog.updated }; draw(); return; }
    const to = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const from = new Date(to.getFullYear(), to.getMonth() - 12, 1);
    const status = spinnerLine('Lade Viertelstundenwerte …');
    body.textContent = '';
    body.append(status);
    await ctx.ensureSpot(from, to, [], { force: true });
    const { points, fine } = await loadFeedinPoints(ctx, pv, from, to, (d, n) => { status.lastChild.textContent = `Lade Viertelstundenwerte … ${d} von ${n}`; });
    if (!box.isConnected) return;
    const spotAt = state.spot ? (t, iv) => state.spot.at(t, iv) : null;
    const first = points.length ? new Date(points[0].t.getFullYear(), points[0].t.getMonth(), 1) : from;
    const result = compareOffers({ offers: market.offers, points, market, spotAt, fine, operator, from: first, to });
    result.kwh = points.reduce((a, p) => a + p.v, 0);
    result.rows.forEach((r) => { r.local = inLocal(r.offer); });
    result.open.forEach((r) => { r.local = inLocal(r.offer); });
    let own = null;
    const periods = feedinPeriods(s);
    if (periods.length) {
      const x = feedinRevenue(points, s, { spotAt, fine });
      const curP = periods[periods.length - 1];
      // Grundgebühr eines eingetragenen Angebots abziehen, damit der Vergleich fair bleibt
      const fee = curP.tariff.kind === 'offer' && curP.tariff.gp ? curP.tariff.gp * Math.max(0, (to.getFullYear() - first.getFullYear()) * 12 + to.getMonth() - first.getMonth()) : 0;
      own = { ...x, revenue: x.revenue - fee, name: curP.name || 'eingetragen' };
    }
    data = { market, result, own, catalogUpdated: catalog.updated };
    if (!points.length) { body.textContent = ''; body.append(h('p', { class: 'empty', text: 'Für die letzten 12 Monate liegen keine Einspeisewerte vor.' })); return; }
    draw();
  })().catch((e) => {
    body.textContent = '';
    body.append(h('p', { class: 'empty', text: e && e.message ? e.message : 'Die Einspeisetarife sind gerade nicht erreichbar.' }));
  });
  return box;
}

