// Audit the fork's Trusted Types policies against the markup in the same file.
// Page titles, URLs, translations and counters must stay out of TrustedHTML.
import assert from 'node:assert/strict';
import {parse} from 'acorn';

export function checkMarkup(source) {
  const tree = parse(source, {ecmaVersion: 'latest', sourceType: 'script'});
  const expected = new Set();
  const sinks = [];
  let allowed, caret;

  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'VariableDeclarator' && node.id.name === '__blancAllowed') {
      assert.equal(node.init.callee.name, 'Set');
      allowed = node.init.arguments[0].elements.map(item => item.value);
      return; // The allowlist itself is never evidence of a packaged literal.
    }
    if (node.type === 'Literal' && typeof node.value === 'string' && /^<svg\b[^]*<\/svg>$/.test(node.value)) {
      assert.doesNotMatch(node.value, /on\w+\s*=|javascript:|<\s*(script|foreignObject|iframe)/i);
      expected.add(node.value);
    }
    if (node.type === 'VariableDeclarator' && node.id.name === 'CARET') caret = node.init.value;
    if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression' &&
        (node.left.property.name ?? node.left.property.value) === 'innerHTML') {
      assert.equal(node.operator, '=');
      assert.equal(node.right.type, 'CallExpression');
      const {callee} = node.right;
      assert.equal(source.slice(callee.start, callee.end), '__blancMarkup.createHTML');
      sinks.push(node.right.arguments[0]);
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else visit(value);
    }
  }
  visit(tree);
  assert.ok(sinks.length, 'expected reviewed HTML sinks');
  for (const rhs of sinks) {
    if (rhs.type !== 'TemplateLiteral') continue;
    // The only interpolation is the packaged caret before empty row spans.
    assert.deepEqual(rhs.expressions.map(v => v.name), ['CARET']);
    assert.ok(expected.has(caret));
    const [before, after] = rhs.quasis.map(q => q.value.cooked);
    assert.equal(before, '');
    assert.match(after, /^(<span class="[a-z -]+"><\/span>)+$/);
    expected.add(caret + after);
  }
  assert.deepEqual(new Set(allowed), expected);
  return expected;
}
