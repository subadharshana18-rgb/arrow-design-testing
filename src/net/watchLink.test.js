require('tsx/cjs/api').register();

const assert = require('node:assert/strict');
const { parseWatchCode } = require('./watchLink.ts');

assert.equal(parseWatchCode('AB23'), 'AB23');
assert.equal(parseWatchCode('ab23'), 'AB23');
assert.equal(parseWatchCode('exp://localhost/--/watch?code=Q7WX'), 'Q7WX');
assert.equal(parseWatchCode('https://example.test/watch?code=Q7WX'), 'Q7WX');
assert.equal(parseWatchCode('dualdart://online?code=Q7WX'), 'Q7WX');
assert.equal(parseWatchCode('https://example.test/watch/Q7WX'), 'Q7WX');
assert.equal(parseWatchCode('A123'), null);
assert.equal(parseWatchCode('not a watch link'), null);

console.log('watch link parsing tests passed');
