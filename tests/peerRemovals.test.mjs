import test from 'node:test';
import assert from 'node:assert/strict';
import { allowsPair, approvedRemovals, pairRemovals, recordRemoval } from '../src/peerRemovals.ts';

test('a fresh scan supersedes old notices for this pair only, including legacy bare IDs', () => {
  const laptop = new Set(['phone', 'another']);
  const phone = new Set();
  recordRemoval(phone, 'laptop');
  assert.equal(allowsPair(laptop, 'laptop', {id:'phone'}), false);
  const ours = pairRemovals(laptop, 'laptop', 'phone');
  const theirs = pairRemovals(phone, 'phone', 'laptop');
  assert.deepEqual(ours, ['phone']);
  const superseded = approvedRemovals('laptop','phone',ours,theirs);
  const delayed = new Set([...phone,...laptop]);
  assert.ok(allowsPair(delayed, 'laptop', {id:'phone',superseded}));
  assert.ok(allowsPair(delayed, 'phone', {id:'laptop',superseded}));
  assert.equal(allowsPair(delayed, 'tablet', {id:'phone'}), false);
  recordRemoval(delayed, 'phone');
  assert.equal(allowsPair(delayed, 'laptop', {id:'phone',superseded}), false);
  assert.equal(allowsPair(delayed, 'phone', {id:'laptop',superseded}), false);
});

test('independent removals of the same key remain distinct and cannot approve a third browser', () => {
  const first = new Set(), second = new Set();
  recordRemoval(first,'phone');
  recordRemoval(second,'phone');
  const device = {id:'phone',superseded:[...first]};
  assert.equal(allowsPair(second,'laptop',device),false);
  assert.throws(()=>approvedRemovals('laptop','phone',[],['tablet']),/Invalid/);
  assert.throws(()=>approvedRemovals('laptop','phone',[],[null]),/Invalid/);
  assert.throws(()=>approvedRemovals('laptop','phone',[],['phone:'+'x'.repeat(121)]),/Invalid/);
});
