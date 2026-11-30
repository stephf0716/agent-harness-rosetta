const assert = require('node:assert/strict');
const vm = require('node:vm');

const { loadIndexContext } = require('../scripts/lib/corpus');

const data = loadIndexContext();
const rows = data.TEAMMATES;

assert.ok(rows.length > 0, 'TEAMMATES must not be empty');
assert.equal(new Set(rows.map(r => r.id)).size, rows.length, 'teammate ids must be unique');
assert.ok(data.TABS.some(t => t.id === 'teammates' && t.hash === 'bots'), 'the Bots tab must keep its #bots hash');
assert.match(data.html, /<main id="panel-teammates"/, 'the teammates tab needs its panel');

const required = ['name', 'kind', 'maker', 'hostq', 'botsq', 'models', 'approvalq', 'scopeq', 'phoneq', 'stored', 'training', 'tracking',
  'portability', 'chat', 'license', 'maturity', 'note', 'url'];
const tabIds = new Set(data.TABS.map(t => t.id));
for (const r of rows) {
  for (const key of required) {
    assert.ok(typeof r[key] === 'string' && r[key].trim(), `${r.id} needs ${key}`);
  }
  assert.ok(data.TEAMMATE_GROUP[r.group], `${r.id} has an unknown group`);
  assert.ok(data.TEAMMATE_BOTS[r.bots], `${r.id} has an unknown bots value`);
  assert.ok(data.TEAMMATE_APPROVAL[r.approval], `${r.id} has an unknown approval value`);
  assert.ok(data.TEAMMATE_SCOPE[r.scope], `${r.id} has an unknown scope value`);
  assert.ok(data.TEAMMATE_PHONE[r.phone], `${r.id} has an unknown phone value`);
  assert.ok(Array.isArray(r.hosts) && r.hosts.length, `${r.id} needs at least one host`);
  for (const h of r.hosts) assert.ok(data.TEAMMATE_HOST[h], `${r.id} has an unknown host ${h}`);
  // A vendor-cloud app runs nowhere else, and only those apps ship their own agent.
  if (r.hosts.includes('vendor')) assert.equal(r.hosts.length, 1, `${r.id} mixes vendor cloud with other hosts`);
  assert.equal(r.group === 'vendor', r.hosts.includes('vendor'), `${r.id}: vendor group and vendor cloud must go together`);
  if (r.alsoIn !== undefined) assert.ok(tabIds.has(r.alsoIn) && r.alsoIn !== 'teammates', `${r.id} links an unknown tab`);
  assert.ok(['verified', 'partial'].includes(r.status), `${r.id} needs a verified or partial status`);
  // A ⚠ in any cell is an unconfirmed claim, so the row must say so.
  const flagged = Object.values(r).some(v => typeof v === 'string' && v.includes('⚠'));
  if (flagged) assert.equal(r.status, 'partial', `${r.id} has a ⚠ cell but is marked verified`);
  if (r.status === 'partial') {
    assert.ok(r.caveat && r.caveat.trim(), `${r.id} is partial and must say why in caveat`);
  } else {
    assert.equal(r.caveat, undefined, `${r.id} is verified and should not carry a caveat`);
  }
  // Not-checked approval is a gap, and the row must be marked as one.
  if (r.approval === 'unknown') assert.equal(r.status, 'partial', `${r.id} has an unchecked approval default`);
}

// A repeated key in a row literal silently keeps the last value, so check the
// source text: each field may appear once per row.
const block = data.html.slice(data.html.indexOf('var TEAMMATES = ['), data.html.indexOf('\n];', data.html.indexOf('var TEAMMATES = [')));
block.split('\n  {\n').slice(1).forEach((src, i) => {
  const keys = [...src.matchAll(/^ {4}(\w+):/gm)].map(m => m[1])
    .concat([...src.matchAll(/, (\w+): /g)].map(m => m[1]));
  const seen = new Set();
  for (const k of keys) {
    assert.ok(!seen.has(k), `${rows[i] ? rows[i].id : i} sets ${k} twice`);
    seen.add(k);
  }
});
for (const r of rows) {
  if (r.privacyq !== undefined) assert.ok(typeof r.privacyq === 'string' && r.privacyq.trim(), `${r.id} has an empty privacyq`);
}

// The host filter must keep a row iff the vendor runs it (cloud) or you can (yours).
const context = { ...data, tmState: { host: 'all', detail: null } };
const start = data.html.indexOf('function tmRows(');
const end = data.html.indexOf('\nfunction ', start + 1);
assert.ok(start >= 0 && end > start, 'could not extract tmRows');
vm.runInNewContext(data.html.slice(start, end), context);
assert.equal(context.tmRows().length, rows.length, 'Any must show every app');
const expect = {
  cloud: r => r.hosts.includes('vendor') || r.hosts.includes('theirs'),
  yours: r => r.hosts.includes('yours')
};
for (const [id, keep] of Object.entries(expect)) {
  assert.ok(data.TEAMMATE_HOSTPICK.some(o => o.id === id), `host filter ${id} must exist`);
  context.tmState.host = id;
  assert.deepEqual(context.tmRows().map(r => r.id).sort(), rows.filter(keep).map(r => r.id).sort(),
    `host filter ${id} must match each row's hosts`);
}

console.log(`AI teammate checks passed for ${rows.length} apps.`);
