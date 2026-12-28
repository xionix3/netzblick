// Helfer: erklärt die Seiten, beantwortet fertige Fragen aus deinen Daten und führt im Sparcheck Schritt für Schritt
// durch die wichtigsten Stellen. Nutzt die Zahlen des Ratgebers (savings.adviceFacts), läuft auf dem Gerät.
import { num, euro, dateNum } from './format.js';
import { enoughForYear, enoughForBase } from './ratgeber.js';

/** Kurze Erklärung je Seite und der nächste sinnvolle Schritt */
export const PAGE_HELP = {
  usage: { text: 'Hier siehst du, wann du wie viel Strom gebraucht hast. Wechsle oben zwischen Tag, Woche, Monat und Jahr; der Vergleich zeigt die Vorperiode.', next: ['Wo kann ich sparen?', 'savings'] },
  costs: { text: 'Was dein Strom gekostet hat, aufgeteilt in Lieferant, Netz und Abgaben. Ohne eingetragenen Tarif rechnet Netzblick nur Netz und Abgaben.', next: ['Tarif eintragen', 'tariff'] },
  savings: { text: 'Grundlast, Spitzen und der Vergleich mit allen Tarifen in deinem Netz, gerechnet mit deinen Viertelstundenwerten. Oben steht, was am meisten bringt.', next: ['Lohnt sich PV?', 'pv'] },
  tariff: { text: 'Trag hier deinen Lieferantentarif ein oder wähle ihn aus der Liste. Mit Neukundenpreis rechnet Netzblick das erste Jahr richtig, danach den regulären Preis.', next: ['Tarife vergleichen', 'savings'] },
  power: { text: 'Deine höchsten Viertelstunden. Ab dem Leistungspreis kosten Spitzen über 10 kW extra; hier siehst du, wann sie entstehen.', next: ['Was kann ich tun?', 'savings'] },
  pv: { text: 'Der PV-Rechner legt die Sonne an deinem Ort über deinen echten Verbrauch: Eigenverbrauch, Einspeisung, mit und ohne Speicher, und wann es sich rechnet.', next: ['Zurück zum Sparen', 'savings'] },
  spot: { text: 'Die Börsenpreise für heute und morgen. Mit einem dynamischen Tarif lohnt es sich, Waschmaschine oder E-Auto in die günstigen Stunden zu legen.', next: ['Lohnt sich ein dynamischer Tarif?', 'savings'] },
  feedin: { text: 'Was deine PV-Anlage eingespeist hat und was es dir gebracht hat. Trag die Einspeisevergütung ein, dann stimmen die Beträge.', next: ['Eigenverbrauch erhöhen', 'pv'] },
  billing: { text: 'Deine Rechnungen und Teilbeträge aus dem Kundenportal. Netzblick rechnet daraus, ob eine Nachzahlung oder ein Guthaben kommt.', next: ['Kosten ansehen', 'costs'] },
  community: { text: 'Energiegemeinschaften teilen Strom in der Nachbarschaft, oft günstiger als vom Lieferanten. Hier findest du welche in deiner Nähe.', next: ['Wo kann ich sparen?', 'savings'] },
};

export const QUESTIONS = [
  ['sparen', 'Wo kann ich sparen?'],
  ['tarif', 'Lohnt sich ein Tarifwechsel?'],
  ['grundlast', 'Warum brauche ich so viel Strom?'],
  ['leistung', 'Was bedeutet der Leistungspreis für mich?'],
  ['dynamisch', 'Lohnt sich ein dynamischer Tarif?'],
  ['pv', 'Lohnt sich PV oder ein Speicher?'],
];

/** Antwort auf eine fertige Frage aus den Fakten → {text, page, label} */
export function answer(q, f, tips = [], { hasTariff = true } = {}) {
  if (!f) return { text: 'Dafür braucht Netzblick deine Viertelstundenwerte der letzten Monate. Sobald sie geladen sind, kann ich antworten.', page: null };
  const save = f.best && f.yearCost != null ? f.yearCost - f.best.total : null;
  const only = (n) => (n === 1 ? 'erst einen Tag' : `erst ${num(n, 0)} Tage`);
  const short = { text: `Ich kenne ${only(f.days)} von dir. Auf ein Jahr hochgerechnet wäre das geraten. Ab etwa vier Wochen vergleiche ich die Tarife mit deinem Verbrauch.`, page: 'savings', label: 'Sparen öffnen' };
  switch (q) {
    case 'sparen': {
      const top = tips.filter((t) => t.euro).sort((a, b) => b.euro - a.euro).slice(0, 3);
      if (!top.length) return { text: 'Gerade sehe ich nichts Großes: Tarif, Grundlast und Spitzen liegen im üblichen Bereich. Schau dir trotzdem den Tarifvergleich an.', page: 'savings', label: 'Tarife vergleichen' };
      return { text: `Am meisten bringt: ${top.map((t) => `${t.title} (bis ${euro(Math.round(t.euro / 10) * 10)} im Jahr)`).join('; ')}.`, page: 'savings', label: 'Sparen öffnen' };
    }
    case 'tarif':
      if (!hasTariff || f.yearCost == null) return { text: 'Dafür muss ich wissen, was du jetzt zahlst. Trag deinen Tarif ein oder wähle ihn aus der Liste, dann vergleiche ich mit allen Tarifen in deinem Netz.', page: 'tariff', label: 'Tarif eintragen' };
      if (!enoughForYear(f)) return short;
      if (save != null && save >= 40) return { text: `Ja: ${f.best.name} käme dich mit deinem Verbrauch ${f.best.later ? 'im ersten Jahr ' : ''}auf etwa ${euro(f.best.total)} statt ${euro(f.yearCost)}, also rund ${euro(Math.round(save / 10) * 10)} weniger.${f.best.later ? ` Ab dem zweiten Jahr ${euro(f.best.later)}.` : ''} Achte auf Bindung und Preisgarantie.`, page: 'savings', label: 'Vergleich ansehen' };
      return { text: `Kaum: Der günstigste Tarif in deinem Netz liegt nur ${save != null && save > 0 ? `${euro(save)} ` : ''}unter deinem. Ein Wechsel lohnt sich eher, wenn dein Neukundenpreis ausläuft oder die Preise steigen.`, page: 'savings', label: 'Vergleich ansehen' };
    case 'grundlast':
      if (f.baseW == null) return { text: 'Dafür fehlen mir die Nachtwerte.', page: 'savings', label: 'Sparen öffnen' };
      if (!enoughForBase(f)) return { text: `Ich kenne ${only(f.baseDays)} von dir. Was bei dir rund um die Uhr läuft, lässt sich erst ab etwa einer Woche sagen.`, page: 'savings', label: 'Sparen öffnen' };
      return { text: `Rund um die Uhr laufen bei dir etwa ${num(f.baseW, 0)} W, das sind ${num((f.baseW / 1000) * 8760, 0)} kWh im Jahr${f.priceCt ? (f.baseGridKwh != null ? `. Davon kommen ${num(f.baseGridKwh, 0)} kWh aus dem Netz, das kostet ${euro(f.baseGridKwh * f.priceCt / 100)}` : ` oder ${euro((f.baseW / 1000) * 8760 * f.priceCt / 100)}`) : ''}. ${f.baseW >= 150 ? 'Das ist eher viel; üblich sind 50 bis 150 W. Typisch sind alte Kühl- und Gefriergeräte, Umwälzpumpen, Server, Aquarien und Geräte im Bereitschaftsbetrieb. Zieh nachts testweise einzelne Stecker und schau am nächsten Tag in die Grundlast.' : 'Das ist im üblichen Bereich.'}`, page: 'savings', label: 'Grundlast ansehen' };
    case 'leistung':
      if (!f.peak) return { text: 'Dafür fehlen mir Viertelstundenwerte.', page: 'power', label: 'Leistung öffnen' };
      return { text: `${f.peak.powerSince ? `Ab ${dateNum(f.peak.powerSince)} ` : ''}zahlt man im Netzentgelt auch für die Leistung. Deine höchste Viertelstunde lag bei ${num(f.peak.maxKw, 1)} kW${f.peak.over ? `, ${num(f.peak.over, 0)}-mal über ${num(f.peak.limitKw, 0)} kW` : ''}. ${f.peak.maxKw > f.peak.limitKw ? 'Verteile große Verbraucher (E-Auto laden, Herd, Wärmepumpe, Trockner) über den Tag, dann bleibt die Spitze niedriger.' : 'Du bleibst unter der Grenze, gut so.'}`, page: 'power', label: 'Spitzen ansehen' };
    case 'dynamisch': {
      if (f.isDynamic) return { text: 'Du hast schon einen dynamischen Tarif. Am meisten holst du heraus, wenn du große Verbraucher in die günstigen Stunden legst; die Börsenpreise zeigt die Seite Börse.', page: 'spot', label: 'Börsenpreise' };
      if (!enoughForYear(f)) return short;
      const d = f.bestDynamic && f.yearCost != null ? f.yearCost - f.bestDynamic.total : null;
      if (d == null) return { text: 'Dafür brauche ich deinen jetzigen Tarif und die Börsenpreise.', page: 'tariff', label: 'Tarif eintragen' };
      return { text: d > 0 ? `Mit ${f.bestDynamic.name} hättest du in den letzten 12 Monaten etwa ${euro(d)} weniger gezahlt, ohne etwas zu ändern. Verlegst du Verbrauch in günstige Stunden, wird es mehr.` : `Eher nicht: Mit ${f.bestDynamic.name} hättest du etwa ${euro(-d)} mehr gezahlt. Es lohnt sich erst, wenn du viel Verbrauch verschieben kannst (E-Auto, Wärmepumpe).`, page: 'savings', label: 'Vergleich ansehen' };
    }
    case 'pv':
      return { text: f.hasPv ? 'Du hast schon eine PV-Anlage. Der PV-Rechner zeigt, ob ein Speicher deinen Eigenverbrauch so erhöht, dass er sich rechnet.' : 'Das rechnet der PV-Rechner mit deinem echten Verbrauch und der Sonne an deinem Ort aus: Eigenverbrauch, Ersparnis und nach wie vielen Jahren sich Anlage und Speicher bezahlt machen.', page: 'pv', label: 'PV-Rechner öffnen' };
    default:
      return { text: '', page: null };
  }
}

/** Sparcheck: Schritte mit Erklärung und Sprung zur passenden Seite */
export function sparcheckSteps(f, tips = [], { hasTariff = true } = {}) {
  const a = (q) => answer(q, f, tips, { hasTariff });
  const steps = [
    { title: 'Dein Tarif', ...(hasTariff ? { text: `Netzblick kennt deinen Lieferantentarif und rechnet damit alle Kosten. ${f && f.firstYearEnd ? `Dein Neukundenpreis endet am ${dateNum(f.firstYearEnd)}.` : ''}`.trim(), page: 'tariff', label: 'Tarif ansehen' } : a('tarif')) },
    { title: 'Deine Grundlast', ...a('grundlast') },
    { title: 'Deine Spitzen', ...a('leistung') },
    { title: 'Tarifvergleich', ...a('tarif') },
    { title: 'Dynamisch oder fix?', ...a('dynamisch') },
    { title: 'Sonne vom eigenen Dach', ...a('pv') },
  ];
  const top = tips.filter((t) => t.id !== 'werte').sort((x, y) => y.prio - x.prio || (y.euro || 0) - (x.euro || 0)).slice(0, 4);
  steps.push({ title: 'Deine Vorschläge', text: top.length ? top.map((t, i) => `${i + 1}. ${t.title}`).join('\n') : 'Alles im grünen Bereich. Der Ratgeber meldet sich, sobald sich etwas lohnt.', page: 'savings', label: 'Zum Sparen' });
  return steps;
}
