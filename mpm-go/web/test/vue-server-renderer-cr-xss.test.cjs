const assert = require('node:assert/strict');
const test = require('node:test');
const { ssrRenderAttrs } = require('@vue/server-renderer');

// Dependabot #130 / GHSA-g2v6-rqmx-r4w6
// Browsers turn a bare CR into LF before tokenization, so an attribute name
// containing CR is split into extra attributes (autofocus + onfocus).
test('ssrRenderAttrs drops attribute names that contain a carriage return', () => {
  const warnings = [];
  const originalWarn = console.warn;
  const originalError = console.error;
  console.warn = (...args) => warnings.push(args.join(' '));
  console.error = (...args) => warnings.push(args.join(' '));

  try {
    const injected = ssrRenderAttrs({
      'x\rautofocus\ronfocus': 'alert(1)',
    });

    assert.equal(injected.includes('\r'), false);
    assert.equal(injected.includes('onfocus'), false);
    assert.equal(injected.includes('autofocus'), false);
    assert.ok(warnings.length > 0);

    const safe = ssrRenderAttrs({ id: 'ok' });
    assert.match(safe, /id="ok"/);
  } finally {
    console.warn = originalWarn;
    console.error = originalError;
  }
});
