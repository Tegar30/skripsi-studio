import test from "node:test";
import assert from "node:assert/strict";
import {
  parseCsvRows,
  rowsToTableHtml,
  csvToTableHtml,
} from "@/lib/csv-table-parser";

test("parseCsvRows: baris sederhana koma", () => {
  assert.deepEqual(parseCsvRows("a,b,c\n1,2,3"), [
    ["a", "b", "c"],
    ["1", "2", "3"],
  ]);
});

test("parseCsvRows: delimiter titik-koma", () => {
  assert.deepEqual(parseCsvRows("a;b;c\n1;2;3"), [
    ["a", "b", "c"],
    ["1", "2", "3"],
  ]);
});

test("parseCsvRows: cell berkutip dengan koma di dalam", () => {
  assert.deepEqual(parseCsvRows('name,desc\n"Smith, J","hello, world"'), [
    ["name", "desc"],
    ["Smith, J", "hello, world"],
  ]);
});

test("parseCsvRows: escaped quote ganda", () => {
  assert.deepEqual(parseCsvRows('a\n"say ""hi"""'), [["a"], ['say "hi"']]);
});

test("parseCsvRows: strip CR, handle CRLF", () => {
  assert.deepEqual(parseCsvRows("a,b\r\n1,2"), [
    ["a", "b"],
    ["1", "2"],
  ]);
});

test("parseCsvRows: baris kosong dibuang", () => {
  assert.deepEqual(parseCsvRows("a,b\n\n\n1,2\n"), [
    ["a", "b"],
    ["1", "2"],
  ]);
});

test("parseCsvRows: trim spasi tiap cell", () => {
  assert.deepEqual(parseCsvRows("  a  , b \n 1 , 2 "), [
    ["a", "b"],
    ["1", "2"],
  ]);
});

test("rowsToTableHtml: baris pertama jadi thead th", () => {
  const html = rowsToTableHtml([
    ["H1", "H2"],
    ["a", "b"],
    ["c", "d"],
  ]);
  assert.match(html, /<thead><tr><th>H1<\/th><th>H2<\/th><\/tr><\/thead>/);
  assert.match(html, /<tbody>/);
  assert.match(html, /<td>a<\/td>/);
  assert.match(html, /<td>d<\/td>/);
});

test("rowsToTableHtml: pad baris pendek ke lebar maksimum", () => {
  const html = rowsToTableHtml([["H1", "H2", "H3"], ["a"]]);
  // baris body dipad jadi 3 cell (2 kosong)
  assert.match(html, /<td>a<\/td><td><\/td><td><\/td>/);
});

test("rowsToTableHtml: escape HTML di cell", () => {
  const html = rowsToTableHtml([
    ["<b>", "&"],
    ["x<y", "a&b"],
  ]);
  assert.match(html, /<th>&lt;b&gt;<\/th>/);
  assert.match(html, /<td>x&lt;y<\/td>/);
  assert.match(html, /<td>a&amp;b<\/td>/);
});

test("rowsToTableHtml: baris kosong difilter, return '' bila semua kosong", () => {
  assert.equal(
    rowsToTableHtml([
      ["", ""],
      ["  ", ""],
    ]),
    ""
  );
});

test("rowsToTableHtml: tabel punya class academic-table", () => {
  const html = rowsToTableHtml([["h"], ["v"]]);
  assert.match(html, /class="academic-table"/);
});

test("csvToTableHtml: end-to-end CSV ke HTML", () => {
  const html = csvToTableHtml("Name,Age\nAli,20");
  assert.match(html, /<th>Name<\/th><th>Age<\/th>/);
  assert.match(html, /<td>Ali<\/td><td>20<\/td>/);
});
