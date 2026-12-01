'use strict';
// Résumé lu dans le livre (9.2) : OPF de Calibre et EPUB, en Node seul (plus de Python).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { summaryFromFile, description } = require('../book-summary');

// Petite archive ZIP (stockée ou compressée), suffisante pour un EPUB de test.
function zip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, text, deflate] of files) {
    const raw = Buffer.from(text), data = deflate ? zlib.deflateRawSync(raw) : raw, n = Buffer.from(name);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(deflate ? 8 : 0, 10);
    central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(n.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, n, data); centrals.push(central, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
function read(t, name, content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'charly résumé '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, name); fs.writeFileSync(file, content);
  const fd = fs.openSync(file, 'r');
  try { return summaryFromFile(fd, fs.fstatSync(fd).size, path.extname(name)); } finally { fs.closeSync(fd); }
}
const OPF = '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
  + '<dc:title>T</dc:title><dc:description>&lt;p&gt;Un &lt;b&gt;tigre&lt;/b&gt; &amp;amp; un   garçon.&lt;/p&gt;</dc:description></metadata></package>';

test('OPF de Calibre : description en texte brut (HTML échappé retiré, espaces réduits)', t => {
  assert.equal(read(t, 'metadata.opf', OPF), 'Un tigre & un garçon.');
  assert.equal(description('<metadata><dc:description/><comments>Ailleurs</comments></metadata>'), 'Ailleurs');
  assert.equal(description('<metadata><dc:title>rien</dc:title></metadata>'), '');
  assert.equal(description('<d:description><![CDATA[<i>Brut</i> &#233;t&#xE9;]]></d:description>'), 'Brut été');
  assert.equal(description(`<dc:description>${'a '.repeat(40000)}</dc:description>`).length, 30000);
});

test('EPUB : container.xml puis OPF, compressés ou non ; archives invalides refusées', t => {
  const container = '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>';
  for (const deflate of [false, true])
    assert.equal(read(t, 'livre.epub', zip([['mimetype', 'application/epub+zip', false], ['META-INF/container.xml', container, deflate], ['OEBPS/content.opf', OPF, deflate]])), 'Un tigre & un garçon.');
  assert.equal(read(t, 'sans.epub', zip([['mimetype', 'application/epub+zip', false]])), '');
  assert.throws(() => read(t, 'faux.epub', Buffer.from('pas une archive du tout, vraiment pas')), /illisible/);
  assert.equal(read(t, 'notes.txt', 'texte'), '');
});
