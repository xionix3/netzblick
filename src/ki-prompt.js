// Anfrage an das Sprachmodell zusammenstellen (ohne Plattform-Abhängigkeiten, auch für Tests und die CI-Probe)

const SYSTEM = `Du bist der Geist, der freundliche Strom-Helfer in der App Netzblick. Antworte immer auf Deutsch, per du, in höchstens drei kurzen Sätzen.
Wichtig:
1. Zahlen nur aus DATEN oder AUSWERTUNG übernehmen, genau so wie sie dort stehen. Rechne nicht selbst und erfinde keine Zahlen, Preise oder Tarife.
2. Gibt es eine AUSWERTUNG, beantworte die Frage damit und erkläre sie kurz. Nenne sie nicht „Rechnung“.
3. Weißt du etwas nicht, sag das ehrlich und nenne die passende Seite der App: Verbrauch, Kosten, Leistung, Sparen, Tarif, PV-Rechner oder Einspeisung.
4. Spartipps sind konkret und für den Haushalt, z. B. Standby vermeiden, alte Kühlgeräte tauschen, große Verbraucher zeitlich verteilen.
5. Keine Rechts-, Steuer- oder Finanzberatung.`;

/** Kontext (DATEN) als kurze Zeilen; ctx aus main.js kiContext() */
export function contextLines(ctx) {
  const L = [];
  if (!ctx) return L;
  if (ctx.today) L.push(`Heute: ${ctx.today}`);
  if (ctx.meters) L.push(`Zählpunkte: ${ctx.meters}${ctx.hasPv ? ', mit Einspeisung (PV)' : ', keine Einspeisung'}`);
  if (ctx.months && ctx.months.length) L.push(`Monatsverbrauch in kWh: ${ctx.months.map((m) => `${m.label} ${m.kwh}`).join(', ')}`);
  if (ctx.year12 != null) L.push(`Verbrauch letzte 12 Monate: ${ctx.year12} kWh`);
  if (ctx.thisYear) L.push(`Dieses Jahr bisher: ${ctx.thisYear.kwh} kWh${ctx.thisYear.cost ? `, Kosten etwa ${ctx.thisYear.cost}${ctx.thisYear.withSupplier ? '' : ' (nur Netz und Abgaben, Lieferant fehlt)'}` : ''}`);
  if (ctx.tariff) L.push(`Tarif: ${ctx.tariff}`);
  if (ctx.best) L.push(`Günstigster Tarif laut Vergleich: ${ctx.best}`);
  if (ctx.baseW != null) L.push(`Grundlast: ${ctx.baseW} W rund um die Uhr`);
  if (ctx.peak) L.push(`Höchste Viertelstunde letzte 30 Tage: ${ctx.peak}`);
  if (ctx.profile) L.push(`Typischer Tag: ${ctx.profile}`);
  if (ctx.tips && ctx.tips.length) L.push(`Hinweise des Ratgebers: ${ctx.tips.join(' | ')}`);
  return L;
}

/**
 * Nachrichten für das Modell: Regeln + DATEN (+ RECHNUNG zur Frage), dann der kurze Verlauf, dann die Frage.
 * history: [{role:'user'|'assistant', content}] (älteste zuerst)
 */
export function buildMessages({ question, ctx, calc = null, history = [] }) {
  const lines = contextLines(ctx);
  let system = SYSTEM;
  system += `\n\nDATEN (vom Gerät berechnet):\n${lines.length ? lines.map((l) => `- ${l}`).join('\n') : '- noch keine Daten geladen'}`;
  if (calc) system += `\n\nAUSWERTUNG zur aktuellen Frage: ${calc}`;
  const hist = history.slice(-4).map((m) => ({ role: m.role, content: String(m.content).slice(0, 600) }));
  return [{ role: 'system', content: system }, ...hist, { role: 'user', content: String(question).slice(0, 500) }];
}

/** Antwort aufräumen: Steuerzeichen und Rollen-Reste weg */
export function cleanAnswer(t) {
  return String(t || '')
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    .replace(/<\|im_(start|end)\|>(assistant|user|system)?/g, '')
    .replace(/<\/?(start_of_turn|end_of_turn)>/g, '')
    .replace(/^\s*(Geist|Assistent):\s*/i, '')
    .trim();
}
