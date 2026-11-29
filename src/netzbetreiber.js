// Österreichische Stromnetzbetreiber: einer je Netzbereich der E-Control (Stand 29.11.2026).
// ready: Netzblick kann sich dort anmelden und die Daten holen (mit echtem Konto getestet).
// Alle anderen erscheinen in der Auswahl ausgegraut, bis sie angebunden und getestet sind.
// Recherche zu Portalen und Schnittstellen: netzblick-intern/NETZBETREIBER.md
//
// powerSince: Umstellung auf den Leistungspreis laut Verordnungsentwurf der E-Control vom 19.11.2026.

export const DEFAULT_OPERATOR = 'burgenland';

export const OPERATORS = [
  { id: 'burgenland', name: 'Netz Burgenland', area: 'Burgenland', ready: true, powerSince: '2028-01-01' },
  { id: 'wien', name: 'Wiener Netze', area: 'Wien', powerSince: '2028-01-01' },
  { id: 'noe', name: 'Netz Niederösterreich', area: 'Niederösterreich', powerSince: '2028-01-01' },
  { id: 'ooe', name: 'Netz Oberösterreich', area: 'Oberösterreich', powerSince: '2028-01-01' },
  { id: 'linz', name: 'LINZ NETZ', area: 'Linz', powerSince: '2028-01-01' },
  { id: 'salzburg', name: 'Salzburg Netz', area: 'Salzburg', powerSince: '2027-10-01' },
  { id: 'steiermark', name: 'Energienetze Steiermark', area: 'Steiermark', powerSince: '2028-01-01' },
  { id: 'graz', name: 'Stromnetz Graz', area: 'Graz', powerSince: '2028-01-01' },
  { id: 'kaernten', name: 'Kärnten Netz', area: 'Kärnten', powerSince: '2027-07-01' },
  { id: 'klagenfurt', name: 'Energie Klagenfurt', area: 'Klagenfurt', powerSince: '2028-01-01' },
  { id: 'tirol', name: 'TINETZ', area: 'Tirol', powerSince: '2028-01-01' },
  { id: 'innsbruck', name: 'Innsbrucker Kommunalbetriebe', area: 'Innsbruck', powerSince: '2028-01-01' },
  { id: 'vorarlberg', name: 'Vorarlberger Energienetze', area: 'Vorarlberg', powerSince: '2028-01-01' },
];

/**
 * Weitere Datenquellen, die später dazukommen sollen.
 * EDA-Portal: nur für Marktteilnehmer, etwa Betreiber einer Energiegemeinschaft (Registrierung über ebUtilities.at).
 */
export const FUTURE_SOURCES = [
  { id: 'eda', name: 'EDA-Portal', area: 'Energiegemeinschaften', why: 'Zugang nur für Betreiber einer Energiegemeinschaft' },
];

export const operatorById = (id) => OPERATORS.find((o) => o.id === id) || null;

/** Gewählter Netzbetreiber aus den Einstellungen; Bestandsnutzer sind immer Netz Burgenland */
export function currentOperator(settings) {
  const o = operatorById(settings && settings.operator);
  return o && o.ready ? o : operatorById(DEFAULT_OPERATOR);
}

/** Hat jemand schon gewählt (oder ist schon angemeldet gewesen)? Dann gleich zur Anmeldung */
export const operatorChosen = (settings) => !!(settings && operatorById(settings.operator));
