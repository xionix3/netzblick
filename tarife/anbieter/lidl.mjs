// Lidl Energie (österreichweit): Preisblätter wie go green energy, siehe lib/gge.mjs.
import { ggeAdapter } from '../lib/gge.mjs';

export default ggeAdapter({ id: 'lidl', name: 'Lidl Energie', host: 'lidl-energie.at', brand: 'Lidl' });
