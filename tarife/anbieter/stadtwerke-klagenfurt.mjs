// Energie Klagenfurt (Stadtwerke Klagenfurt): Strom Loyal; Preisblatt „o-netz“ gilt außerhalb des eigenen Netzes.
import { sheetTariff } from '../lib/adapter.mjs';

export default {
  id: 'stw-klagenfurt',
  name: 'Energie Klagenfurt',
  web: 'https://www.stw.at',
  areas: null,
  sources: [{ url: 'https://www.stw.at/privat/energie/strom/stromkunde-werden/', links: /preisblatt_strom-loyal|preisblatt_heizung-und-waermepumpe/i, max: 4, linksOnly: true }],
  parse(pages) {
    const out = [];
    for (const p of pages) {
      const heat = /heizung|waermepumpe/i.test(p.url);
      const t = sheetTariff(p, { id: heat ? 'waerme-loyal' : 'strom-loyal', name: heat ? 'Heizung und Wärmepumpe Loyal' : 'Strom Loyal' });
      if (t) { if (heat) t.note = 'für Heizung und Wärmepumpe'; out.push(t); }
    }
    return out;
  },
};
