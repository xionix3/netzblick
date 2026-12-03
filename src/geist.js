// Der Geist: Netzblicks Helfer, angelehnt an den Geist im Logo von geister-it (weiß, schwarze Kappe, türkiser Akzent).
// Als SVG gezeichnet, damit er in jeder Größe und im Dunkelmodus scharf bleibt.

/** SVG-Text des Geists; mood: 'froh' | 'denkt' */
export function geistSvg({ size = 40, mood = 'froh', title = 'Geist' } = {}) {
  const mouth = mood === 'denkt'
    ? '<path d="M27 40 q5 2 10 0" fill="none" stroke="#14202b" stroke-width="2.2" stroke-linecap="round"/>'
    : '<path d="M25 38 q7 8 14 0 z" fill="#14202b"/><path d="M28.5 41.5 q3.5 2.5 7 0" fill="#e86a7b"/>';
  const dots = mood === 'denkt' ? '<g fill="#2bb5a3"><circle cx="54" cy="10" r="2.6"/><circle cx="59" cy="4.5" r="1.8"/></g>' : '';
  return `<svg class="geist" viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-label="${title}" xmlns="http://www.w3.org/2000/svg">
<title>${title}</title>
<path d="M12 34 C12 18 21 10 32 10 C43 10 52 18 52 34 L52 54 C49 51 46 51 43.5 55 C41 51 37 51 34.5 55 C32 51 28 51 25.5 55 C23 51 19 51 16.5 55 C15 52 13.5 51 12 52 Z" fill="#fff" stroke="#14202b" stroke-width="2"/>
<path d="M14 22 C16 12 25 7 33 7 C42 7 49 12 51 21 C44 18.5 22 18.5 14 22 Z" fill="#14202b"/>
<path d="M44 20.5 C50 20 56 21.5 58 23.5 C54 24.5 49 24 44 23 Z" fill="#14202b"/>
<path d="M29 11.5 l3 -3 l3 3 l-3 2 z" fill="#2bb5a3"/>
<ellipse cx="25.5" cy="30" rx="3.6" ry="4.6" fill="#14202b"/><ellipse cx="38.5" cy="30" rx="3.6" ry="4.6" fill="#14202b"/>
<circle cx="26.6" cy="28.4" r="1.3" fill="#fff"/><circle cx="39.6" cy="28.4" r="1.3" fill="#fff"/>
<ellipse cx="20" cy="36" rx="2.6" ry="1.6" fill="#f3b3bd" opacity=".8"/><ellipse cx="44" cy="36" rx="2.6" ry="1.6" fill="#f3b3bd" opacity=".8"/>
${mouth}${dots}</svg>`;
}

/** Geist als DOM-Element */
export function geist(opts = {}) {
  const span = document.createElement('span');
  span.className = 'geist-wrap';
  span.innerHTML = geistSvg(opts);
  return span;
}
