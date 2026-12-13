'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const search = require('../assets/search.js');
// Search semantics use a fixture independent of changing procurement flags.
// These copies are not the employee-facing catalog.
const catalog = require('../data/products.json').products;
const products = catalog.map(p => ({ ...p, active: true }));
const activeProducts = catalog.filter(p => p.active !== false);

function find(query) {
  const compiled = search.resolve(query, products);
  return products.filter(product => search.score(product, compiled) > 0);
}

function includes(query, id) {
  return find(query).some(product => product.id === id);
}

test('Coke includes Coca-Cola and Diet Coke, but not Sprite or Fanta', () => {
  assert.ok(includes('Coke', 'walmart-161'));
  assert.ok(includes('Coke', 'walmart-094'));
  assert.ok(includes('Coca Cola', 'sams-022'));
  assert.ok(find('Coke').every(p => p.brand === 'Coca-Cola' || p.brand === 'Diet Coke'));
});

test('Coke Zero and Diet Coke remain distinct varieties', () => {
  assert.ok(includes('Coke Zero', 'walmart-098'));
  assert.ok(!find('Coke Zero').some(p => p.brand === 'Diet Coke'));
  assert.ok(includes('Diet Coke', 'walmart-094'));
  assert.ok(!includes('Diet Coke', 'walmart-098'));
});

test('Common brand nicknames resolve without loose ownership matching', () => {
  assert.ok(includes('Mtn Dew', 'sams-030'));
  assert.ok(includes('Mt Dew', 'sams-030'));
  assert.ok(includes('7 up', 'walmart-096'));
  assert.ok(find('redbull').some(p => p.brand === 'Red Bull'));
  assert.ok(includes('Body Armor', 'sams-141'));
  assert.ok(includes('Power Aid', 'sams-156'));
  assert.ok(find('Pepsi').every(p => p.brand !== 'Mountain Dew'));
});

test('Pack quantity and individual size are different dimensions', () => {
  assert.ok(includes('12 pack', 'walmart-041'));
  assert.ok(!includes('12 pack', 'walmart-051'));
  assert.ok(includes('24 pack', 'walmart-051'));
  assert.ok(includes('Coke 2 liter', 'walmart-161'));
  assert.ok(!includes('12 pack', 'sams-141'));
});

test('Search words work in any order and with equivalent units', () => {
  const ids = q => find(q).map(p => p.id).sort();
  assert.deepEqual(ids('Sprite 2 liter'), ids('2L Sprite'));
  assert.ok(includes('Sprite 2-Liter', 'walmart-091'));
  assert.ok(includes('Gatorade 24pk', 'sams-153'));
  assert.ok(includes('24 pack Gatorade', 'sams-154'));
  assert.deepEqual(ids('Monster 24 pack Zero'), ids('24Pk Zero Monster'));
});

test('Product number searches remain exact, including leading zeroes', () => {
  assert.ok(includes('13857469882', 'sams-026'));
  assert.ok(!includes('1385746988', 'sams-026'));
});

test('Typing a prefix continues to work', () => {
  assert.ok(includes('Mount', 'sams-030'));
});

test('Empty search leaves products available for normal browsing', () => {
  assert.ok(search.score(products[0], search.compile('')) > 0);
  assert.ok(search.score(products[0], search.compile('  ')) > 0);
});

test('Brand typos recover only when ordinary search has no results', () => {
  assert.ok(includes('Gatoraid', 'sams-153'));
  assert.ok(includes('Gatoraid 24 pack', 'sams-154'));
  assert.ok(includes('Monstor', 'sams-033'));
  assert.ok(find('Monstor').some(p => p.brand === 'Monster'));
  assert.ok(find('Pepsy').some(p => p.brand === 'Pepsi'));
  assert.ok(includes('Mnoster', 'sams-033')); // adjacent transposition
  assert.equal(search.resolve('Gatoraid', products).correction?.to, 'gatorade');
});

test('Exact queries keep priority and do not add approximate brands', () => {
  assert.equal(search.resolve('Pepsi', products).correction, undefined);
  assert.equal(search.resolve('Coke Zero', products).correction, undefined);
  assert.ok(!find('Coke Zero').some(p => p.brand === 'Diet Coke'));
  assert.ok(find('Coke').every(p => p.brand === 'Coca-Cola' || p.brand === 'Diet Coke'));
  assert.ok(find('Pepsi').every(p => p.brand !== 'Mountain Dew'));
});

test('Short words and item numbers are never autocorrected', () => {
  assert.equal(search.resolve('Coka', products).correction, undefined);
  assert.equal(search.resolve('Zreo', products).correction, undefined);
  assert.equal(search.resolve('1385746988', products).correction, undefined);
  assert.equal(search.resolve('24 pak', products).correction, undefined);
  assert.ok(!includes('12 pack', 'walmart-051'));
});

test('Ambiguous misspellings are left alone', () => {
  const synthetic = [
    {brand: 'Baking', productName: 'Baking Mix', packCount: '1Pk', individualSize:'12 oz.'},
    {brand: 'Taking', productName: 'Taking Mix', packCount: '1Pk', individualSize:'12 oz.'}
  ];
  assert.equal(search.resolve('Making', synthetic).correction, undefined);
});

test('Words outside the actual catalog are never guessed from a dictionary', () => {
  assert.equal(search.resolve('qwertyuiop', products).correction, undefined);
  assert.equal(find('qwertyuiop').length, 0);
});

// The real catalog must exclude every inactive product, even on exact ID searches.
test('Employee search respects real catalog activation flags', () => {
  for (const p of catalog.filter(p => p.active === false)) {
    const q = search.resolve(p.id, activeProducts);
    assert.ok(!activeProducts.some(item => item.id === p.id && search.score(item, q) > 0));
  }
  const approved = ['sams-033','sams-034','sams-035','sams-036','sams-038','sams-039','sams-040','sams-041','sams-042','sams-044','sams-045','sams-046','sams-047','sams-048','sams-050','sams-051','sams-054','sams-146','sams-147','sams-012','sams-013'];
  for (const id of approved) assert.ok(activeProducts.some(p => p.id === id && search.score(p, search.compile(id)) > 0));
  assert.ok(!activeProducts.some(p => p.brand === 'Monster' && p.retailerKey === 'walmart'));
  assert.ok(!activeProducts.some(p => ['sams-052','sams-053','sams-037','sams-043','sams-049','sams-064','sams-065'].includes(p.id)));
});
