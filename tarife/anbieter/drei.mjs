// Drei Energie (österreichweit): Preisblätter wie go green energy, siehe lib/gge.mjs.
import { ggeAdapter } from '../lib/gge.mjs';

export default ggeAdapter({ id: 'drei', name: 'Drei Energie', host: 'drei-energie.at', brand: 'Drei' });
