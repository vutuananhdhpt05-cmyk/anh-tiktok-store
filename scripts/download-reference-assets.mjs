import { mkdir, writeFile } from 'node:fs/promises';
const base = 'https://mcdn.coolmate.me/uploads/';
const sources = {
  'campaign-winter.jpg': '2026/12/18/hero-desk-ko_text.jpg?aio=w-2048',
  'women-crop.jpg': 'May2025/ao-croptop-pickleball-dink-shot-6-trang_65.jpg?aio=w-700',
  'women-crop-alt.jpg': 'May2025/ao-croptop-pickleball-dink-shot-7-trang_72.jpg?aio=w-700',
  'women-legging.jpg': 'March2025/legging-7-8-yoga-coolflex-light-support-3-nau-mocha-1_91.jpg?aio=w-700',
  'women-legging-alt.jpg': 'March2025/legging-7-8-yoga-coolflex-light-support-2-nau-mocha-1_79.jpg?aio=w-700',
  'women-skirt.jpg': '2026/09/29/chan-vay-the-thao-nu-2-tang-seamless-cap-cao-navy_11.jpg?aio=w-700',
  'women-skirt-alt.jpg': '2026/09/29/chan-vay-the-thao-nu-2-tang-seamless-cap-cao-navy_10.jpg?aio=w-700',
  'men-pickle.jpg': 'May2025/ao-thun-nam-pickleball-dink-shot-6448-trang_53.jpg?aio=w-700',
  'men-pickle-alt.jpg': 'May2025/ao-thun-nam-pickleball-dink-shot-6484-trang_26.jpg?aio=w-700',
  'men-puffer.jpg': '2026/12/15/look-book-bryan-thumb_7_1.JPG?aio=w-700',
  'women-fleece.jpg': '2026/12/12/set-ni-nu-soft-fleece-den-navy_26.jpg?aio=w-700',
  'women-fleece-alt.jpg': '2026/11/12/ao-ni-nu-half-zip-co-cao-softfleece-kh.jpg?aio=w-700',
  'men-winter.jpg': '2026/12/18/set-ao-phao-ultrawarm-ket-hop-quan-jeans-slim-fit-xanh-den-new_21.jpg?aio=w-700',
  'men-winter-alt.jpg': '2026/12/18/ao-phao-nhe-ultrawarm-co-mu-new-2026-xamdamv2_4.JPG?aio=w-700',
  'men-bond.jpg': '2026/11/09/ao-khoac-2-lop-bondtech-den_3.jpg?aio=w-700',
};
const root = new URL('../assets/reference/', import.meta.url);
await mkdir(root, { recursive: true });
const entries = Object.entries(sources);
for (let i = 0; i < entries.length; i += 4) {
  await Promise.all(entries.slice(i, i + 4).map(async ([file, source]) => {
    const response = await fetch(base + source, { signal: AbortSignal.timeout(30000) });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new Error(`Image failed: ${file}, ${response.status}`);
    await writeFile(new URL(file, root), Buffer.from(await response.arrayBuffer()));
    console.log(`Saved ${file}`);
  }));
}
await writeFile(new URL('sources.json', root), JSON.stringify(Object.fromEntries(entries.map(([file, source]) => [file, base + source])), null, 2));
