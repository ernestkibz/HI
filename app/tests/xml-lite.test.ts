/**
 * xml-lite.ts hardening regression tests.
 * Verifies that the security guards and parser correctness hold.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseXml, decodeXmlText, escapeXmlText, escapeXmlAttr } from '../src/lib/xml-lite.ts';

// ---------------------------------------------------------------------------
// Security guards
// ---------------------------------------------------------------------------

test('xml-lite: null byte in input is rejected', () => {
  assert.throws(
    () => parseXml('<root>hello\0world</root>'),
    /null bytes/i,
  );
});

test('xml-lite: null byte in attribute is rejected', () => {
  assert.throws(
    () => parseXml('<root attr="val\0ue">x</root>'),
    /null bytes/i,
  );
});

test('xml-lite: DOCTYPE declaration is rejected (XXE prevention)', () => {
  assert.throws(
    () => parseXml('<!DOCTYPE foo SYSTEM "file:///etc/passwd"><root/>'),
    /DOCTYPE/i,
  );
});

test('xml-lite: DOCTYPE in lowercase is also rejected', () => {
  assert.throws(
    () => parseXml('<!doctype foo><root/>'),
    /DOCTYPE/i,
  );
});

test('xml-lite: document exceeding 50 MB is rejected', () => {
  // Build a string just over 50 MB without actually allocating full XML;
  // we fabricate a string of the required length.
  const big = 'x'.repeat(50 * 1024 * 1024 + 1);
  assert.throws(
    () => parseXml(big),
    /exceeds maximum allowed size/i,
  );
});

test('xml-lite: nesting depth of 101 is rejected', () => {
  // Build 101 levels of nesting.
  const open = '<a>'.repeat(101);
  const close = '</a>'.repeat(101);
  assert.throws(
    () => parseXml(open + 'text' + close),
    /nesting exceeds maximum/i,
  );
});

test('xml-lite: nesting depth of exactly 100 is accepted', () => {
  const open = '<a>'.repeat(100);
  const close = '</a>'.repeat(100);
  // Should not throw.
  const root = parseXml(open + 'x' + close);
  assert.equal(root.name, 'a');
});

// ---------------------------------------------------------------------------
// Entity decoding
// ---------------------------------------------------------------------------

test('xml-lite: standard XML entities decode correctly', () => {
  assert.equal(decodeXmlText('&amp;'), '&');
  assert.equal(decodeXmlText('&lt;'), '<');
  assert.equal(decodeXmlText('&gt;'), '>');
  assert.equal(decodeXmlText('&quot;'), '"');
  assert.equal(decodeXmlText('&apos;'), "'");
});

test('xml-lite: numeric character references decode correctly', () => {
  assert.equal(decodeXmlText('&#65;'), 'A');
  assert.equal(decodeXmlText('&#x41;'), 'A');
  assert.equal(decodeXmlText('&#x1F600;'), '😀');
});

test('xml-lite: surrogate codepoints are left as-is (not decoded)', () => {
  // Surrogates (U+D800–U+DFFF) are invalid in XML and must not produce
  // corrupted text.  The decoder should leave the entity unreplaced.
  const result = decodeXmlText('&#xD800;');
  // Must not throw and must not produce a lone surrogate string.
  assert.ok(typeof result === 'string');
  // Should be unchanged (entity preserved as-is).
  assert.equal(result, '&#xD800;');
});

// ---------------------------------------------------------------------------
// Text escaping
// ---------------------------------------------------------------------------

test('xml-lite: escapeXmlText escapes &, < and >', () => {
  assert.equal(escapeXmlText('a & b < c > d'), 'a &amp; b &lt; c &gt; d');
});

test('xml-lite: escapeXmlAttr escapes &, <, >, " and \'', () => {
  assert.equal(escapeXmlAttr('a"b\'c'), 'a&quot;b&apos;c');
});

// ---------------------------------------------------------------------------
// Parser correctness
// ---------------------------------------------------------------------------

test('xml-lite: valid minimal document parses correctly', () => {
  const root = parseXml('<?xml version="1.0"?><root attr="val"><child>text</child></root>');
  assert.equal(root.name, 'root');
  assert.equal(root.attrs['attr'], 'val');
  assert.equal(root.children.length, 1);
  const child = root.children[0];
  assert.equal(child.type, 'element');
  if (child.type === 'element') {
    assert.equal(child.name, 'child');
    assert.equal(child.children[0].type, 'text');
    if (child.children[0].type === 'text') {
      assert.equal(child.children[0].text, 'text');
    }
  }
});

test('xml-lite: namespace-prefixed attributes are accessible', () => {
  const root = parseXml('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p/></w:document>');
  assert.equal(root.name, 'w:document');
  assert.ok('xmlns:w' in root.attrs);
});

test('xml-lite: CDATA sections are treated as text', () => {
  const root = parseXml('<root><![CDATA[some <unescaped> content]]></root>');
  const child = root.children[0];
  assert.equal(child.type, 'text');
  if (child.type === 'text') {
    assert.equal(child.text, 'some <unescaped> content');
  }
});

test('xml-lite: mismatched closing tag throws', () => {
  assert.throws(
    () => parseXml('<a><b></a></b>'),
    /mismatched|closing/i,
  );
});

test('xml-lite: unclosed element throws', () => {
  assert.throws(
    () => parseXml('<a><b>text</b>'),
    /unclosed/i,
  );
});
