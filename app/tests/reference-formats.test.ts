import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectReferenceFormat,
  parseEndNoteEnw,
  parseEndNoteXml,
  parseMarcXml,
  parseMedline,
  parseReferenceFile,
} from '../src/lib/reference-formats.ts';

const enw = `%0 Journal Article
%A Lovelace, Ada
%A Hopper, Grace
%T Notes on the engine
%J Journal of Computing
%D 1843
%V 4
%P 12-20
%R 10.1000/engine
%U https://example.org/engine
%X A historical note.

%0 Book
%T Analytical engine manual
%D 1844
`;

const endnoteXml = `<?xml version="1.0"?>
<xml><records>
  <record>
    <ref-type name="Journal Article">17</ref-type>
    <contributors><authors>
      <author><name>Ada Lovelace</name></author>
      <author><name>Grace Hopper</name></author>
    </authors></contributors>
    <titles><title>Notes on the engine</title><secondary-title>Journal of Computing</secondary-title></titles>
    <dates><year>1843</year></dates>
    <volume>4</volume><pages>12-20</pages>
    <electronic-resource-num>10.1000/engine</electronic-resource-num>
    <urls><related-urls><url>https://example.org/engine</url></related-urls></urls>
    <abstract>A historical note.</abstract>
  </record>
  <record><titles><title></title></titles></record>
</records></xml>`;

const nbib = `PMID- 12345678
TI  - Notes on the engine.
AU  - Lovelace A
AU  - Hopper G
DP  - 1843 Jan
JT  - Journal of Computing
TA  - J Comput
VI  - 4
PG  - 12-20
LID - 10.1000/engine [doi]
AB  - A historical note.

PMID- 99999999
TI  - A second paper
DP  - 2020
`;

const marcXml = `<?xml version="1.0"?>
<collection xmlns="http://www.loc.gov/MARC21/slim">
  <record>
    <datafield tag="100"><subfield code="a">Lovelace, Ada</subfield></datafield>
    <datafield tag="245"><subfield code="a">Notes on the engine</subfield></datafield>
    <datafield tag="264"><subfield code="c">1843</subfield></datafield>
    <datafield tag="773"><subfield code="t">Journal of Computing</subfield><subfield code="g">vol. 4</subfield></datafield>
    <datafield tag="856"><subfield code="u">https://example.org/engine</subfield></datafield>
  </record>
</collection>`;

test('parseEndNoteEnw reads tagged records and skips untitled ones', () => {
  const refs = parseEndNoteEnw(enw);
  assert.equal(refs.length, 2);
  assert.equal(refs[0].title, 'Notes on the engine');
  assert.equal(refs[0].authors, 'Lovelace, Ada and Hopper, Grace');
  assert.equal(refs[0].journal, 'Journal of Computing');
  assert.equal(refs[0].year, '1843');
  assert.equal(refs[0].volume, '4');
  assert.equal(refs[0].pages, '12-20');
  assert.equal(refs[0].doi, '10.1000/engine');
  assert.equal(refs[0].type, 'article');
  assert.equal(refs[1].type, 'book');
});

test('parseEndNoteXml reads titles, contributors and identifiers', () => {
  const refs = parseEndNoteXml(endnoteXml);
  assert.equal(refs.length, 1);
  assert.equal(refs[0].title, 'Notes on the engine');
  assert.equal(refs[0].authors, 'Ada Lovelace and Grace Hopper');
  assert.equal(refs[0].journal, 'Journal of Computing');
  assert.equal(refs[0].year, '1843');
  assert.equal(refs[0].doi, '10.1000/engine');
  assert.equal(refs[0].url, 'https://example.org/engine');
  assert.equal(refs[0].abstract, 'A historical note.');
});

test('parseMedline reads tags, DOI lines and continuation lines', () => {
  const refs = parseMedline(nbib);
  assert.equal(refs.length, 2);
  assert.equal(refs[0].title, 'Notes on the engine.');
  assert.equal(refs[0].authors, 'Lovelace A and Hopper G');
  assert.equal(refs[0].year, '1843');
  assert.equal(refs[0].journal, 'Journal of Computing');
  assert.equal(refs[0].doi, '10.1000/engine');
  assert.equal(refs[0].key, 'pmid12345678');
  assert.equal(refs[1].year, '2020');
  assert.equal(refs[1].doi, '');
});

test('parseMarcXml reads title, authors, journal and year', () => {
  const refs = parseMarcXml(marcXml);
  assert.equal(refs.length, 1);
  assert.equal(refs[0].title, 'Notes on the engine');
  assert.equal(refs[0].authors, 'Lovelace, Ada');
  assert.equal(refs[0].journal, 'Journal of Computing');
  assert.equal(refs[0].year, '1843');
  assert.equal(refs[0].type, 'article');
  assert.equal(refs[0].url, 'https://example.org/engine');
});

test('detectReferenceFormat uses extension then content', () => {
  assert.equal(detectReferenceFormat('refs.bib', ''), 'bibtex');
  assert.equal(detectReferenceFormat('refs.ris', ''), 'ris');
  assert.equal(detectReferenceFormat('refs.enw', ''), 'endnote');
  assert.equal(detectReferenceFormat('refs.nbib', ''), 'medline');
  assert.equal(detectReferenceFormat('refs.json', ''), 'csl');
  assert.equal(detectReferenceFormat('refs.xml', endnoteXml), 'endnote-xml');
  assert.equal(detectReferenceFormat('refs.xml', marcXml), 'marcxml');
  assert.equal(detectReferenceFormat('refs.xml', '<x/>'), 'unknown');
  assert.equal(detectReferenceFormat('notes.txt', enw), 'endnote');
  assert.equal(detectReferenceFormat('notes.txt', nbib), 'medline');
  assert.equal(detectReferenceFormat('notes.txt', '@book{a, title={T}}'), 'bibtex');
  assert.equal(detectReferenceFormat('notes.txt', 'TY  - JOUR\nTI  - T'), 'ris');
  assert.equal(detectReferenceFormat('notes.txt', '[{"title":"T"}]'), 'csl');
  assert.equal(detectReferenceFormat('notes.txt', 'plain text'), 'unknown');
});

test('parseReferenceFile dispatches to the right parser', () => {
  assert.equal(parseReferenceFile('refs.enw', enw).length, 2);
  assert.equal(parseReferenceFile('refs.xml', endnoteXml)[0].title, 'Notes on the engine');
  assert.equal(parseReferenceFile('refs.nbib', nbib).length, 2);
  assert.equal(parseReferenceFile('refs.xml', marcXml)[0].title, 'Notes on the engine');
  assert.equal(parseReferenceFile('refs.ris', 'TY  - JOUR\nTI  - T\nER  - \n').length, 1);
  assert.deepEqual(parseReferenceFile('refs.txt', 'nothing'), []);
});
