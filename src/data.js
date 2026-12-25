export const colors = {
  black: { name: 'Đen', hex: '#292b29' },
  white: { name: 'Trắng', hex: '#f9f8f3' },
  gray: { name: 'Xám', hex: '#969993' },
  navy: { name: 'Navy', hex: '#26354a' },
  green: { name: 'Xanh olive', hex: '#7b826a' },
  mocha: { name: 'Nâu mocha', hex: '#796354' },
  beige: { name: 'Be', hex: '#d7cbbb' },
  indigo: { name: 'Xanh indigo', hex: '#354666' },
  lightblue: { name: 'Xanh nhạt', hex: '#9bbdd5' },
  blue: { name: 'Xanh dương', hex: '#3982ba' },
  red: { name: 'Đỏ', hex: '#ae3441' },
  pink: { name: 'Hồng', hex: '#e4a2b6' },
  purple: { name: 'Tím', hex: '#ab91c2' },
  emerald: { name: 'Xanh ngọc lục', hex: '#00835c' },
};
export const productSizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '28', '29', '30', '31', '32', '33', '34', '36', '38', 'Freesize'];
export const categories = { ao: 'Áo', quan: 'Quần', phukien: 'Phụ kiện' };
const rows = [
  ['tee-essential', 'Áo thun Essential Cotton', 'ao', 'tee', 199000, 249000, ['black', 'white', 'green'], '100% cotton 240gsm, mềm mại và thoáng khí. Form relaxed, cổ bo dày dặn, dễ phối trong mọi ngày.', true, 'BEST SELLER'],
  ['tee-boxy', 'Áo thun Boxy Everyday', 'ao', 'tee', 249000, 0, ['white', 'black', 'gray'], 'Cotton compact 260gsm đứng form. Dáng boxy rộng vừa, vai rơi nhẹ và đường may gọn.', true, 'NEW'],
  ['short-active', 'Quần short Active Move', 'quan', 'short', 229000, 289000, ['black', 'navy', 'green'], '90% polyester tái chế, 10% spandex. Co giãn bốn chiều, nhanh khô, có túi khóa kéo.', false, ''],
  ['polo-signature', 'Áo polo Signature Piqué', 'ao', 'polo', 329000, 0, ['green', 'navy', 'white'], 'Cotton piqué pha 5% spandex. Cổ dệt có độ đứng, thoáng khí, phù hợp đi học và đi làm.', true, 'NEW'],
  ['pants-cargo', 'Quần Cargo Daily Utility', 'quan', 'cargo', 459000, 559000, ['green', 'black'], 'Vải cotton twill bền bỉ, túi hộp tiện dụng. Ống suông, cạp điều chỉnh, thoải mái di chuyển.', false, ''],
  ['hoodie-weekend', 'Áo hoodie Weekend Club', 'ao', 'hoodie', 499000, 599000, ['gray', 'black', 'navy'], 'Nỉ chân cua 350gsm, 80% cotton. Mũ hai lớp, túi trước rộng và cổ tay bo mềm.', false, ''],
  ['tank-motion', 'Áo tank top Motion', 'ao', 'tank', 179000, 0, ['black', 'white', 'navy'], 'Polyester thể thao thoát ẩm nhanh. Thiết kế sát nách linh hoạt cho buổi tập và ngày năng động.', true, 'NEW'],
  ['pants-jogger', 'Quần jogger Comfort Fit', 'quan', 'jogger', 379000, 0, ['gray', 'black', 'navy'], 'Cotton pha spandex co giãn. Cạp chun mềm, bo gấu nhẹ và túi hai bên.', false, ''],
  ['cap-essential', 'Mũ lưỡi trai Essential', 'phukien', 'cap', 149000, 189000, ['navy', 'black', 'green'], 'Cotton twill 6 múi, logo thêu tối giản. Khóa kim loại điều chỉnh, vòng đầu 54–60cm.', true, ''],
  ['bag-tote', 'Túi tote Everyday Carry', 'phukien', 'bag', 159000, 0, ['white', 'black'], 'Canvas cotton dày dặn, kích thước 36 × 40cm. Ngăn nhỏ bên trong, quai dài đeo vai.', false, ''],
  ['socks-crew', 'Tất Crew Club · Bộ 3 đôi', 'phukien', 'socks', 99000, 129000, ['white', 'gray', 'black'], 'Cotton chải kỹ pha sợi đàn hồi. Đệm êm lòng bàn chân, cổ tất ôm nhẹ, phù hợp chân 36–43.', false, ''],
  ['jacket-wind', 'Áo khoác Urban Wind', 'ao', 'jacket', 549000, 0, ['navy', 'black', 'green'], 'Nylon nhẹ cản gió, lót lưới thoáng. Khóa kéo hai chiều, túi trong và gấu áo điều chỉnh.', true, 'NEW'],
];
export const products = rows.map((r, i) => ({
  id: r[0], name: r[1], category: r[2], type: r[3], price: r[4], originalPrice: r[5], colors: r[6], description: r[7], isNew: r[8], badge: r[9],
  sizes: r[2] === 'phukien' ? ['Freesize'] : ['S', 'M', 'L', 'XL'],
  createdAt: 120 - i, rating: (4.7 + (i % 3) / 10).toFixed(1), reviews: 28 + i * 17,
  image: `assets/products/${r[0]}.svg`, hoverImage: `assets/products/${r[0]}-alt.svg`,
  audience: 'men', sport: ['short', 'tank', 'jogger', 'polo'].includes(r[3]), bestSeller: [0, 2, 3, 7].includes(i),
}));
const photoRows = [
  ['women-crop', 'Áo crop top nữ Pickleball Dink Shot', 'ao', 153000, 279000, 'white', 'women', true, 'Chất vải thể thao nhẹ, thoáng khí. Dáng crop trẻ trung cho những buổi tập năng động.'],
  ['women-legging', 'Quần legging 7/8 CoolFlex', 'quan', 321000, 459000, 'mocha', 'women', true, 'Co giãn linh hoạt, cạp cao ôm nhẹ. Phù hợp yoga, pilates và vận động hàng ngày.'],
  ['women-skirt', 'Chân váy thể thao Seamless 2 tầng', 'quan', 465000, 599000, 'navy', 'women', true, 'Thiết kế hai tầng thoải mái, cạp cao, dễ phối cùng áo thể thao.'],
  ['men-pickle', 'Áo thun nam Pickleball Dink Shot', 'ao', 281000, 349000, 'white', 'men', true, 'Phom thể thao thoải mái, nhẹ và thoát ẩm. Dành cho cả sân tập lẫn những ngày xuống phố.'],
  ['men-puffer', 'Áo phao gile Ultrawarm', 'ao', 559000, 699000, 'beige', 'men', false, 'Áo phao không tay giữ ấm vừa phải, dễ kết hợp với áo dài tay hoặc hoodie.'],
  ['women-fleece', 'Bộ thể thao nữ Softfleece', 'ao', 673000, 898000, 'navy', 'women', false, 'Bộ nỉ mềm gồm áo và quần đồng màu. Kiểu dáng thoải mái cho thời tiết se lạnh.'],
  ['men-winter', 'Set áo phao & quần jeans Winter', 'ao', 999000, 1185000, 'gray', 'men', false, 'Bộ phối áo phao và quần jeans cho mùa lạnh. Phom dễ mặc, phù hợp đi học và đi làm.'],
  ['men-bond', 'Áo khoác 2 lớp BondTech', 'ao', 695000, 799000, 'black', 'men', false, 'Thiết kế hai lớp cản gió, có mũ và túi bên. Lựa chọn gọn nhẹ cho ngày chuyển mùa.'],
];
products.push(...photoRows.map((r, i) => ({
  id: r[0], name: r[1], category: r[2], type: r[2] === 'ao' ? 'tee' : 'jogger', price: r[3], originalPrice: r[4], colors: [r[5]], audience: r[6], sport: r[7], description: r[8],
  sizes: ['S', 'M', 'L', 'XL'], isNew: true, badge: 'NEW', bestSeller: i < 4, createdAt: 200 - i, rating: '4.9', reviews: 36 + i * 9, photo: true,
  image: `assets/reference/${r[0]}.jpg`, hoverImage: `assets/reference/${r[0]}${['men-puffer', 'men-bond'].includes(r[0]) ? '' : '-alt'}.jpg`,
})));
export function productImage(p, color = p.colors[0], back = false) {
  if (p.imageVariants?.[color]) return p.imageVariants[color][back ? 'back' : 'front'] || p.image;
  return p.photo ? ((back ? p.hoverImage : p.image) || p.image) : `assets/products/${p.id}-${color}${back ? '-alt' : ''}.svg`;
}
let catalogRevision = null;
export async function loadProducts() {
  const response = await fetch('/api/products', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('Không thể tải sản phẩm từ máy chủ.');
  const data = await response.json();
  if (!Array.isArray(data.products) || typeof data.revision !== 'string') throw new Error('Dữ liệu sản phẩm không hợp lệ.');
  if (catalogRevision === data.revision) return false;
  products.splice(0, products.length, ...data.products); catalogRevision = data.revision;
  return true;
}
export const findProduct = id => products.find(p => p.id === id);
// Stock belongs to each size/color variant, not the product as a whole.
export function stockFor(product, size, color) {
  if (!product || !product.sizes.includes(size) || !product.colors.includes(color)) return 0;
  if (product.active === false) return 0;
  if (product.stock) return product.stock[color]?.[size] || 0;
  if (product.id === 'tee-boxy' && size === 'XL' && color === 'white') return 0;
  return product.category === 'phukien' ? 15 : 8;
}
