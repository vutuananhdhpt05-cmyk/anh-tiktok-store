import { mkdir, writeFile } from 'node:fs/promises';
import { products, colors } from '../src/data.js';
const output = new URL('../assets/', import.meta.url);
await mkdir(new URL('products/', output), { recursive: true });
const svg = (body, bg = '#eeefea', view = '0 0 450 555') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}"><defs><linearGradient id="fabric" x1="0" y1="0" x2="1" y2=".4"><stop stop-color="#fff" stop-opacity=".14"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".15"/></linearGradient><filter id="shadow" x="-40%" y="-30%" width="180%" height="170%"><feDropShadow dx="4" dy="17" stdDeviation="13" flood-color="#242a21" flood-opacity=".16"/></filter><filter id="noise"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope=".035"/></feComponentTransfer><feBlend in="SourceGraphic" mode="multiply"/></filter></defs><rect width="100%" height="100%" fill="${bg}"/>${body}</svg>`;
function garment(type, color, back = false) {
  const dark = color === '#f9f8f3' ? '#545b4b' : '#e7ecdf';
  let d, details = '', extra = '';
  if (['tee', 'polo', 'hoodie', 'jacket', 'tank'].includes(type)) {
    d = type === 'tank' ? 'M178 112 194 105Q225 135 256 105L274 112Q267 172 301 193L306 412Q225 430 144 412L149 193Q183 174 178 112Z' : type === 'hoodie' || type === 'jacket' ? 'M171 132 118 155 72 368 118 384 163 248 153 430Q225 439 297 430L287 248 332 384 378 368 332 155 279 132Z' : 'M173 127 120 149 68 239 124 273 155 227 151 414Q225 430 299 414L295 227 326 273 382 239 330 149 277 127Q225 151 173 127Z';
    details += `<path d="M173 127Q225 182 277 127" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="9"/><path d="M177 127Q225 165 273 127" fill="none" stroke="${dark}" stroke-opacity=".14" stroke-width="3"/><path d="M159 405Q225 419 291 405M156 227l8 149M295 227l-9 149" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="2"/>`;
    if (type === 'polo') details += `<path d="m172 126 22-13 31 17 31-17 21 13-26 39-26-29-26 29Z" fill="${color}" stroke="#000" stroke-opacity=".2"/><path d="M225 136v70" stroke="#000" stroke-opacity=".25" stroke-width="13"/><circle cx="225" cy="160" r="2" fill="${dark}"/><circle cx="225" cy="184" r="2" fill="${dark}"/>`;
    if (type === 'hoodie') { extra = `<path d="M171 139Q147 63 225 65Q303 63 279 139L251 159 225 139 199 159Z" fill="${color}" stroke="#000" stroke-opacity=".15"/><path d="M184 133Q185 85 225 82Q265 85 266 133L225 145Z" fill="#000" opacity=".18"/>`; details += `<path d="M191 145v97M259 145v97" stroke="${dark}" stroke-width="3" stroke-opacity=".65"/>${back ? '' : '<path d="M182 317h86l16 66H166Z" fill="#000" opacity=".07"/><path d="m181 317-14 48m102-48 14 48" stroke="#000" stroke-opacity=".2" stroke-width="3"/>'}`; }
    if (type === 'jacket') { details += `<path d="M225 135v296" stroke="${dark}" stroke-width="3" stroke-opacity=".45"/><path d="m171 320-6 57m114-57 6 57" stroke="${dark}" stroke-opacity=".4" stroke-width="3"/><path d="m172 132 12-25h82l12 25-53 23Z" fill="${color}" stroke="#000" stroke-opacity=".3"/>`; }
    if (back) details += `<text x="225" y="225" fill="${dark}" opacity=".65" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" font-weight="700" letter-spacing="3">EVERYDAY.</text><text x="225" y="241" fill="${dark}" opacity=".5" text-anchor="middle" font-family="Arial,sans-serif" font-size="7" letter-spacing="2">YOUR WAY.</text>`;
    else details += `<text x="268" y="207" fill="${dark}" opacity=".8" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" font-weight="700" font-style="italic">at.</text>`;
  } else if (['short', 'cargo', 'jogger'].includes(type)) {
    const short = type === 'short';
    d = short ? 'M137 150Q225 163 313 150L337 370 238 382 225 274 211 382 113 370Z' : 'M151 89Q225 101 299 89L315 454 243 463 225 225 207 463 135 454Z';
    const y = short ? 150 : 89;
    details = `<path d="M${short ? 137 : 151} ${y + 19}Q225 ${y + 32} ${short ? 313 : 299} ${y + 19}" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="4"/><path d="M220 ${y + 23}v62m10-62v68" stroke="${dark}" stroke-opacity=".6" stroke-width="3"/><path d="m${short ? 145 : 158} ${y + 35} 25 35m${short ? 305 : 292} ${y + 35}-25 35" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="3"/>`;
    if (type === 'cargo') details += '<path d="M140 249h66v85h-68Zm104 0h66l2 85h-68Z" fill="#000" opacity=".1"/><path d="M140 249h66v18h-66Zm104 0h66v18h-66Z" fill="#fff" opacity=".06"/>';
    if (type === 'jogger') details += '<path d="m135 433 73 8-1 22-72-9m107-13 73-8v21l-72 9" fill="#000" opacity=".18"/>';
    if (back) details += `<path d="M167 ${y + 50}h40v47h-40Zm77 0h40v47h-40Z" fill="#000" opacity=".12"/>`;
    else details += `<text x="278" y="${y + 100}" fill="${dark}" opacity=".75" font-family="Arial" font-size="13" font-style="italic" font-weight="700">at.</text>`;
  } else if (type === 'cap') {
    d = 'M112 297Q103 167 221 159Q323 159 335 286Q235 328 112 297Z';
    details = `<path d="M221 159Q264 206 263 300M221 159Q169 203 163 301" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="2"/><ellipse cx="221" cy="161" rx="8" ry="5" fill="${color}"/><path d="M112 297Q243 336 335 286Q411 317 344 350Q246 383 112 297Z" fill="${color}" stroke="#000" stroke-opacity=".2"/><path d="M137 309Q254 361 347 332" fill="none" stroke="${dark}" stroke-opacity=".2"/>${back ? '<path d="M177 290q38-67 75 6" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="12"/>' : `<text x="214" y="260" fill="${dark}" opacity=".8" font-family="Arial" font-size="33" font-weight="700" font-style="italic">at.</text>`}`;
  } else if (type === 'bag') {
    d = 'M124 203 320 203 339 435Q223 462 105 435Z';
    extra = `<path d="M161 222V145Q161 87 192 90Q221 91 220 145V213M228 213V145Q228 87 260 90Q289 90 289 145V222" fill="none" stroke="${color}" stroke-width="14"/><path d="M161 222V145Q161 87 192 90Q221 91 220 145V213" fill="none" stroke="#000" stroke-opacity=".1" stroke-width="2"/>`;
    details = `<path d="m123 213-9 215q110 24 215 0l-10-215" fill="none" stroke="#000" stroke-opacity=".1" stroke-width="2"/>${back ? '' : `<text x="223" y="320" text-anchor="middle" fill="${dark}" font-family="Arial" font-size="24" font-weight="700" letter-spacing="-1">EVERYDAY.</text><text x="223" y="342" text-anchor="middle" fill="${dark}" font-family="Arial" font-size="10" letter-spacing="3">YOUR WAY.</text>`}`;
  } else {
    d = 'M123 137h70v181q5 31-26 49l-52 40q-31 20-49-7-16-25 10-45l47-34ZM260 161h70v181q5 31-26 49l-52 40q-31 20-49-7-16-25 10-45l47-34Z';
    details = `<path d="M123 170h70m-70 13h70m67 11h70m-70 13h70" stroke="${dark}" stroke-width="5" opacity=".6"/><path d="M137 145v160m12-160v160m12-160v160m12-160v160M274 169v160m12-160v160m12-160v160m12-160v160" stroke="#000" stroke-opacity=".06" stroke-width="2"/>`;
  }
  return `<g filter="url(#shadow)">${extra}<path d="${d}" fill="${color}"/><path d="${d}" fill="url(#fabric)"/>${details}</g>`;
}
for (const [index, p] of products.entries()) {
  if (p.photo) continue;
  for (const [i, color] of p.colors.entries()) {
    for (const back of [false, true]) {
      const body = `<ellipse cx="225" cy="479" rx="133" ry="12" fill="#546149" opacity=".045"/><g transform="${back ? 'translate(9 0) rotate(-3 225 280)' : 'rotate(2 225 280)'}">${garment(p.type, colors[color].hex, back)}</g><text x="24" y="530" font-family="Arial" font-size="8" letter-spacing="2" fill="#7d8578">ANH TIKTOK / EVERYDAY ESSENTIALS</text>`;
      const content = svg(body, ['#eeefea', '#eaece7', '#e9ece7', '#eeede8'][index % 4]);
      await writeFile(new URL(`products/${p.id}-${color}${back ? '-alt' : ''}.svg`, output), content);
      if (i === 0) await writeFile(new URL(`products/${p.id}${back ? '-alt' : ''}.svg`, output), content);
    }
  }
}
await writeFile(new URL('collection-shirts.svg', output), svg(`<g transform="translate(230 -65) rotate(12 150 150) scale(.65)">${garment('tee', '#f9f8f3')}</g><g transform="translate(125 -75) rotate(-12 150 150) scale(.65)">${garment('tee', '#7b826a')}</g>`, '#e8ede3', '0 0 440 260'));
await writeFile(new URL('collection-pants.svg', output), svg(`<g transform="translate(210 -66) rotate(15 150 150) scale(.65)">${garment('cargo', '#7b826a')}</g><g transform="translate(135 -45) rotate(-12 150 150) scale(.65)">${garment('short', '#292b29')}</g>`, '#eeefec', '0 0 440 260'));
await writeFile(new URL('collection-accessories.svg', output), svg(`<g transform="translate(205 -110) rotate(12 150 150) scale(.66)">${garment('bag', '#f9f8f3')}</g><g transform="translate(100 -15) rotate(-15 150 150) scale(.55)">${garment('cap', '#26354a')}</g>`, '#e9eae5', '0 0 440 260'));
await writeFile(new URL('hero-fallback.svg', output), svg(`<path d="M0 500 600 210v390H0" fill="#8d9582"/><circle cx="410" cy="150" r="180" fill="#c4ccba"/><g transform="translate(63 0) rotate(-12 225 280) scale(1.05)">${garment('tee', '#292b29')}</g><g transform="translate(255 170) rotate(15 225 280) scale(.75)">${garment('short', '#7b826a')}</g>`, '#b5bdab', '0 0 600 600'));
console.log('Generated local product and collection illustrations.');
