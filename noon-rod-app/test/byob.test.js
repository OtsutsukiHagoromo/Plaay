import test from 'node:test';
import assert from 'node:assert/strict';
import { boxProblems } from '../lib/byob.js';

const li = (variant, qty, props = []) => ({ title: 'Build Your Own Mix', variant_title: variant, quantity: qty, properties: props });
const boxProps = (box) => [{ name: 'Mix', value: 'ABCDE' }, { name: 'Flavours', value: 'x' }, { name: '_box', value: box }];

test('a full box from the builder is fine', () => {
  assert.deepEqual(boxProblems([li('Slab 80g', 4, boxProps('b1')), li('Truffle 60g', 2, boxProps('b1')), { title: 'Bar Bunch', quantity: 2, properties: [] }]), []);
});

test('one loose truffle piece with only the express marker is flagged', () => {
  const p = boxProblems([li('Truffle 60g', 1, [{ name: '_plx', value: '1' }, { name: '_plx_pin', value: '25.19,55.26' }])]);
  assert.equal(p.length, 1);
  assert.match(p[0], /without box contents/);
});

test('a box under 6 pieces is flagged', () => {
  const p = boxProblems([li('Slab 80g', 2, boxProps('b2')), li('Truffle 60g', 2, boxProps('b2'))]);
  assert.match(p[0], /4 pieces, fewer than 6/);
});
