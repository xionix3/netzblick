// Post ENERGIE (mit VERBUND): Post Strom BONUS mit Rabatt im ersten Jahr.
export default {
  id: 'post',
  name: 'Post ENERGIE',
  web: 'https://www.post.at/p/postenergie',
  areas: null,
  sources: ['https://www.post.at/p/postenergie'],
  parse(pages) {
    const t = pages[0].text;
    const ap = /Arbeitspreis\s+([\d,]+)\s*Cent\s*[–-]/i.exec(t);
    const gp = /Grundpreis\s+([\d,]+)\s*€\s*[–-]/i.exec(t);
    const pct = /Rabatt\S*\s+von\s+([\d,]+)\s*%/i.exec(t) || /entspricht\s+([\d,]+)\s*%\s*Rabatt/i.exec(t);
    if (!ap) return [];
    const n = (s) => parseFloat(s.replace(',', '.'));
    const out = { id: 'strom-bonus', name: 'Post Strom BONUS', kind: 'fixed', ap: n(ap[1]), gp: gp ? n(gp[1]) : 0, eco: true, src: pages[0].url };
    if (pct) { out.note = `im ersten Jahr ${pct[1]} % Rabatt auf den Energiepreis`; out.rabatt1 = num(pct[1]); }
    return [out];
  },
};
