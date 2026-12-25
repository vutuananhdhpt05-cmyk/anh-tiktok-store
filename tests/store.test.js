import test from 'node:test';
import assert from 'node:assert/strict';
import { products, stockFor } from '../src/data.js';
import { normalizeCart, totals, filterProducts } from '../src/store.js';
const item = { id: 'tee-essential', size: 'M', color: 'black', quantity: 1 };
test('catalog has 20 products with valid variants', () => {
  assert.equal(products.length, 20);
  assert.equal(new Set(products.map(p => p.id)).size, 20);
  assert.equal(stockFor(products[1], 'XL', 'white'), 0);
});
test('cart rejects corrupted storage and unknown or invalid variants', () => {
  assert.deepEqual(normalizeCart({ items: [] }), []);
  assert.deepEqual(normalizeCart([null, {}, { ...item, id: 'bad' }, { ...item, size: 'XXL' }, { ...item, color: 'pink' }, { ...item, quantity: -2 }, { ...item, quantity: 1.2 }]), []);
});
test('cart merges exact variants and caps stock without merging sizes', () => {
  const cart = normalizeCart([item, { ...item, quantity: 20 }, { ...item, size: 'L', quantity: 2 }]);
  assert.equal(cart.length, 2); assert.equal(cart[0].quantity, 8); assert.equal(cart[1].quantity, 2);
});

test('cart clamps both individual and merged quantities to the API limit',()=>{
  const product=products.find(p=>p.id===item.id),original=product.stock;
  try{
    product.stock={black:{M:200}};
    assert.equal(normalizeCart([{...item,quantity:100}])[0].quantity,99);
    assert.equal(normalizeCart([{...item,quantity:70},{...item,quantity:70}])[0].quantity,99);
  }finally{product.stock=original;}
});
test('coupon, shipping, totals and empty cart behave consistently', () => {
  assert.deepEqual(totals([item], 'HELLO10'), { subtotal: 199000, discount: 19900, shipping: 30000, total: 209100, count: 1 });
  assert.equal(totals([{ ...item, quantity: 3 }], 'hello10').shipping, 0);
  assert.equal(totals([{ id: 'hoodie-weekend', size: 'M', color: 'black', quantity: 1 }], 'HELLO10').shipping, 0);
  assert.equal(totals([], 'HELLO10').total, 0);
  assert.equal(totals([item], 'INVALID').discount, 0);
});
test('search ignores Vietnamese accents and matches categories', () => {
  assert.equal(filterProducts({ query: 'ao thun' }).length, 3);
  assert.equal(filterProducts({ query: 'PHU KIEN' }).length, 3);
  assert.equal(filterProducts({ query: '<script>alert(1)</script>' }).length, 0);
});
test('audience, sports and bestseller filters combine with category', () => {
  const women = filterProducts({ audience: 'women' });
  assert.equal(women.length, 4);
  const sportsPants = filterProducts({ audience: 'women', sport: true, category: 'quan' });
  assert.equal(sportsPants.length, 2);
  assert.ok(sportsPants.every(p => p.audience === 'women' && p.sport && p.category === 'quan'));
  assert.ok(filterProducts({ category: 'bestseller' }).length > 0);
  assert.ok(filterProducts({ category: 'bestseller' }).every(p => p.bestSeller));
});
test('combined filters match an in-stock size/color pair', () => {
  const found = filterProducts({ category: 'ao', sizes: ['XL'], selectedColors: ['white'], price: '200to400' });
  assert.ok(found.length > 0);
  assert.ok(!found.some(p => p.id === 'tee-boxy'));
  assert.ok(found.every(p => p.price >= 200000 && p.price <= 400000));
});
test('sorts, sale filter and empty state are correct', () => {
  const sorted = filterProducts({ sort: 'price-asc' });
  assert.ok(sorted.every((p, i) => !i || p.price >= sorted[i - 1].price));
  assert.ok(filterProducts({ category: 'sale' }).every(p => p.originalPrice > p.price));
  assert.ok(filterProducts({ category: 'new' }).every(p => p.isNew));
  assert.equal(filterProducts({ category: 'phukien', sizes: ['S'] }).length, 0);
});
