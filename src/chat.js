// Daten-Chat des Geists: versteht typische Fragen in eigenen Worten und antwortet mit deinen Zahlen.
// Läuft überall ohne Download und ohne Dienst im Netz. Ein KI-Modell auf dem Gerät (später) nutzt dieselben Rechnungen.
import { num, euro, dateNum, MONTHS_LONG } from './format.js';
import { answer as helperAnswer } from './helfer.js';

const DAY = 864e5;
const d0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const MONTHS = MONTHS_LONG.map((m) => m.toLowerCase());
const MONTH_ALIASES = { januar: 0, jänner: 0, jaenner: 0, feber: 1 };

/** Zeitraum aus der Frage → {from, to (exklusiv), label, kind} ; Standard: dieser Monat */
export function parsePeriod(q, now = new Date()) {
  const t = q.toLowerCase();
  const today = d0(now);
  const y = now.getFullYear();
  const m = now.getMonth();
  const mk = (from, to, label, kind, explicit = true) => ({ from, to, label, kind, explicit });
  let r;
  if ((r = /letzten?\s+(\d{1,3})\s+tage/.exec(t))) { const n = Number(r[1]); return mk(new Date(today - (n - 1) * DAY), new Date(+today + DAY), `in den letzten ${n} Tagen`, 'days'); }
  if (/\bvorgestern\b/.test(t)) return mk(new Date(today - 2 * DAY), new Date(today - DAY), 'vorgestern', 'day');
  if (/\bgestern\b/.test(t)) return mk(new Date(today - DAY), today, 'gestern', 'day');
  if (/\bheute\b/.test(t)) return mk(today, new Date(+today + DAY), 'heute', 'day');
  const monday = new Date(today - ((today.getDay() + 6) % 7) * DAY);
  if (/(letzte|vorige|vergangene)n?\s+woche/.test(t)) return mk(new Date(monday - 7 * DAY), monday, 'letzte Woche', 'week');
  if (/(diese|aktuelle)r?\s+woche/.test(t)) return mk(monday, new Date(+monday + 7 * DAY), 'diese Woche', 'week');
  if (/(letzte|vorige|vergangene)n?\s+monat/.test(t)) return mk(new Date(y, m - 1, 1), new Date(y, m, 1), `im ${MONTHS_LONG[(m + 11) % 12]}`, 'month');
  if (/(letzte|vorige|vergangene)s?\s+jahr|vorjahr/.test(t) && !/gleich|vergleich/.test(t)) return mk(new Date(y - 1, 0, 1), new Date(y, 0, 1), `${y - 1}`, 'year');
  if (/(dieses|heuer|aktuelle)s?\s*jahr|\bheuer\b/.test(t)) return mk(new Date(y, 0, 1), new Date(y + 1, 0, 1), `${y}`, 'year');
  for (const [name, idx] of [...MONTHS.map((n, i) => [n, i]), ...Object.entries(MONTH_ALIASES)]) {
    if (new RegExp(`\\b${name}\\b`).test(t)) {
      const yr = /\b(20\d{2})\b/.exec(t);
      const year = yr ? Number(yr[1]) : idx > m ? y - 1 : y;
      return mk(new Date(year, idx, 1), new Date(year, idx + 1, 1), `im ${MONTHS_LONG[idx]} ${year}`, 'month');
    }
  }
  if ((r = /\b(20\d{2})\b/.exec(t))) { const yr = Number(r[1]); return mk(new Date(yr, 0, 1), new Date(yr + 1, 0, 1), `${yr}`, 'year'); }
  return mk(new Date(y, m, 1), new Date(y, m + 1, 1), `im ${MONTHS_LONG[m]}`, 'month', false);
}

/** gleich langer Zeitraum davor bzw. ein Jahr davor */
export function previousPeriod(p) {
  if (p.kind === 'month') return { from: new Date(p.from.getFullYear(), p.from.getMonth() - 1, 1), to: p.from };
  if (p.kind === 'year') return { from: new Date(p.from.getFullYear() - 1, 0, 1), to: p.from };
  return { from: new Date(p.from - (p.to - p.from)), to: p.from };
}
export const yearBefore = (p) => ({ from: new Date(p.from.getFullYear() - 1, p.from.getMonth(), p.from.getDate()), to: new Date(p.to.getFullYear() - 1, p.to.getMonth(), p.to.getDate()) });

/** Was wird gefragt? → {intent, period, compare} */
export function parse(q, now = new Date()) {
  const t = q.toLowerCase().trim();
  const has = (re) => re.test(t);
  let intent = 'verbrauch';
  if (has(/^(hallo|hi|servus|grüß|griaß|hey|moin|guten (morgen|tag|abend))/)) intent = 'hallo';
  else if (has(/danke|super|toll|passt/) && t.length < 25) intent = 'danke';
  else if (has(/wer bist|was kannst|hilfe|was weißt/)) intent = 'hilfe';
  else if (has(/wo .*spar|sparen|günstiger werden|weniger zahlen/)) intent = 'sparen';
  else if (has(/tarif ?wechsel|anbieter ?wechsel|wechseln|lieferant/)) intent = 'tarif';
  else if (has(/dynamisch|börse|spot/)) intent = 'dynamisch';
  else if (has(/\bpv\b|photovoltaik|solar|speicher|akku/)) intent = 'pv';
  else if (has(/leistungspreis/)) intent = 'leistung';
  else if (has(/grundlast|standby|nachts|ständig|dauernd/)) intent = 'grundlast';
  else if (has(/einspeis|eingespeist|verkauft/)) intent = 'einspeisung';
  else if (has(/spitze|maximal|höchste leistung|\bkw\b(?!h)|leistung/)) intent = 'spitze';
  else if (has(/wann .*(meist|viel|höchst)|uhrzeit|tageszeit|wochenende/)) intent = 'profil';
  else if (has(/kost|euro|€|zahl|teuer|rechnung|preis/)) intent = 'kosten';
  else if (has(/durchschnitt|pro tag|täglich|am tag/)) intent = 'schnitt';
  const period = parsePeriod(t, now);
  // passt die Frage sicher zu einer Rechnung? (sonst rät der Daten-Chat nur „Verbrauch diesen Monat“)
  const matched = intent !== 'verbrauch' || period.explicit || has(/verbrauch|verbraucht|kwh|strom (gebraucht|braucht)|wie viel/);
  return { intent, period, matched, compare: has(/vergleich|vorjahr|mehr als|weniger als|gegenüber|\bvs\b|zum letzten/) };
}

const pctText = (a, b) => (b > 0 ? `${a >= b ? '+' : '−'}${num(Math.abs((a / b - 1) * 100), 0)} %` : '');

/**
 * Antwort auf eine Frage. api: {sumKwh(from,to), days(from,to): Tage mit Werten, cost(from,to), peak(from,to), profile(days), feedin(from,to),
 * facts(), tips(), hasTariff} – alles async außer hasTariff. → {text, page?, label?}
 */
export async function reply(q, api, now = new Date()) {
  const p = parse(q, now);
  const r = await answerFor(p, api, now);
  return { ...r, intent: p.intent, matched: p.matched };
}

async function answerFor(p, api, now) {
  const per = p.period;
  const future = per.from > now;
  switch (p.intent) {
    case 'hallo': return { text: 'Hallo! Ich bin der Geist von Netzblick. Frag mich zu deinem Verbrauch, deinen Kosten, Spitzen oder wo du sparen kannst, zum Beispiel „Wie viel habe ich letzten Monat verbraucht?“.' };
    case 'danke': return { text: 'Gern! Frag einfach weiter.' };
    case 'hilfe': return { text: 'Ich rechne mit den Daten aus deinem Smart Meter, direkt auf deinem Gerät. Ich kann: Verbrauch und Kosten für Tage, Wochen, Monate und Jahre, Vergleiche mit dem Vorjahr, höchste Spitzen, wann du am meisten brauchst, Grundlast, Einspeisung, und ob sich Tarifwechsel, dynamischer Tarif oder PV lohnen.' };
    case 'sparen': case 'tarif': case 'dynamisch': case 'pv': case 'leistung': case 'grundlast': {
      const f = await api.facts();
      return helperAnswer(p.intent, f, await api.tips(), { hasTariff: api.hasTariff });
    }
    default: break;
  }
  if (future) return { text: `${per.label} liegt noch in der Zukunft, dafür gibt es noch keine Werte.` };
  const to = per.to > now ? now : per.to;
  if (p.intent === 'spitze') {
    const pk = await api.peak(per.from, to);
    if (!pk) return { text: `Für ${per.label.replace(/^im /, 'den ')} habe ich keine Viertelstundenwerte.`, page: 'power', label: 'Leistung öffnen' };
    return { text: `Deine höchste Viertelstunde ${per.label} war am ${dateNum(pk.t)} um ${String(pk.t.getHours()).padStart(2, '0')}:${String(pk.t.getMinutes()).padStart(2, '0')} mit ${num(pk.kw, 1)} kW.${pk.kw > 10 ? ' Das liegt über 10 kW; ab dem Leistungspreis kostet so eine Spitze extra.' : ''}`, page: 'power', label: 'Spitzen ansehen' };
  }
  if (p.intent === 'profil') {
    const pr = await api.profile(30);
    if (!pr) return { text: 'Dafür brauche ich Viertelstundenwerte der letzten Wochen.' };
    return { text: `In den letzten 30 Tagen brauchst du am meisten zwischen ${pr.topHour} und ${pr.topHour + 1} Uhr (im Schnitt ${num(pr.topKwh, 2)} kWh pro Stunde), am wenigsten zwischen ${pr.lowHour} und ${pr.lowHour + 1} Uhr. ${Math.abs(pr.weekendFactor - 1) < 0.05 ? 'Am Wochenende brauchst du etwa gleich viel wie unter der Woche.' : `Am Wochenende etwa ${num(Math.abs(pr.weekendFactor - 1) * 100, 0)} % ${pr.weekendFactor > 1 ? 'mehr' : 'weniger'} pro Tag als unter der Woche.`}`, page: 'usage', label: 'Verbrauch ansehen' };
  }
  if (p.intent === 'einspeisung') {
    const k = await api.feedin(per.from, to);
    if (k == null) return { text: 'Ich finde keinen Zählpunkt mit Einspeisung.' };
    return { text: `${cap(per.label)} hast du ${num(k, 1)} kWh eingespeist.`, page: 'feedin', label: 'Einspeisung ansehen' };
  }
  const kwh = await api.sumKwh(per.from, to);
  if (kwh == null) return { text: `Für ${per.label.replace(/^im /, 'den ')} habe ich keine Werte.` };
  // Schnitt über die Tage mit Werten: Der Zähler oder die Datei beginnt vielleicht erst mittendrin
  const all = Math.max(1, Math.round((to - per.from) / DAY));
  const have = (api.days && (await api.days(per.from, to))) || all;
  const days = Math.min(have, all);
  const gaps = all - days > Math.max(2, all * 0.05);
  if (p.intent === 'schnitt') return { text: `${cap(per.label)} hast du im Schnitt ${num(kwh / days, 1)} kWh pro Tag gebraucht (${num(kwh, 0)} kWh in ${num(days, 0)} Tagen).` };
  if (p.intent === 'kosten') {
    const c = await api.cost(per.from, to);
    if (!c) return { text: `${cap(per.label)} hast du ${num(kwh, 1)} kWh gebraucht. Die Kosten kann ich erst rechnen, wenn ich deinen Tarif kenne.`, page: 'tariff', label: 'Tarif eintragen' };
    return { text: `${cap(per.label)} hat dein Strom etwa ${euro(c.total)} gekostet${c.withSupplier ? '' : ' (nur Netz und Abgaben, ohne Lieferant)'}, bei ${num(kwh, 1)} kWh, also ${num((c.total / kwh) * 100, 1)} Cent pro kWh im Schnitt.`, page: 'costs', label: 'Kosten ansehen' };
  }
  let text = `${cap(per.label)} hast du ${num(kwh, 1)} kWh verbraucht${days > 1 ? `, im Schnitt ${num(kwh / days, 1)} kWh pro Tag` : ''}.${gaps ? ` Werte gibt es nur für ${num(days, 0)} von ${num(all, 0)} Tagen.` : ''}`;
  if (p.compare || per.kind !== 'day') {
    const prevP = p.compare ? yearBefore({ from: per.from, to }) : previousPeriod({ ...per, to });
    const prev = await api.sumKwh(prevP.from, prevP.to);
    const prevDays = prev && api.days ? await api.days(prevP.from, prevP.to) : days;
    // verschieden viele Tage mit Werten: ein Vergleich der Summen wäre schief
    if (prev && Math.abs(prevDays - days) > Math.max(3, days * 0.1)) text += ` ${p.compare ? 'Ein Jahr davor' : 'Im Zeitraum davor'} gibt es an ${num(prevDays, 0)} Tagen Werte, im Schnitt ${num(prev / prevDays, 1)} kWh pro Tag.`;
    else if (prev) text += ` ${p.compare ? 'Im selben Zeitraum ein Jahr davor' : 'Im Zeitraum davor'} waren es ${num(prev, 1)} kWh (${pctText(kwh, prev)}).`;
  }
  return { text, page: 'usage', label: 'Verbrauch ansehen' };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export const CHAT_SUGGESTIONS = ['Wie viel habe ich letzten Monat verbraucht?', 'Was hat mein Strom dieses Jahr gekostet?', 'Wann war meine höchste Spitze?', 'Wann brauche ich am meisten Strom?', 'Wo kann ich sparen?'];
