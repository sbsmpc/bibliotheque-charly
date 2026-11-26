'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { XMLParser } = require('fast-xml-parser');

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text'
});

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns:dc="http://purl.org/dc/elements/1.1/"
         xmlns:opf="http://www.idpf.org/2007/opf">
  <metadata>
    <dc:title>Les aventures d'Écho &amp; Charly</dc:title>
    <dc:creator opf:role="aut">Émilie Martin</dc:creator>
    <dc:identifier opf:scheme="ISBN">9782070612758</dc:identifier>
    <meta name="calibre:series" content="Les aventures de Charly"/>
    <meta name="calibre:series_index" content="2.5"/>
  </metadata>
</package>`;

const m = parser.parse(xml).package.metadata;

test('XML : titre, accents et entites', () => {
  assert.equal(m['dc:title'], "Les aventures d'Écho & Charly");
});

test('XML : auteur', () => {
  assert.equal(m['dc:creator']['#text'], 'Émilie Martin');
});

test('XML : ISBN', () => {
  assert.equal(
    String(m['dc:identifier']['#text']),
    '9782070612758'
  );
});

test('XML : attribut ISBN', () => {
  assert.equal(m['dc:identifier']['@_opf:scheme'], 'ISBN');
});

test('XML : serie Calibre', () => {
  assert.equal(m.meta[0]['@_content'], 'Les aventures de Charly');
});

test('XML : numero de tome decimal', () => {
  assert.equal(m.meta[1]['@_content'], '2.5');
});
