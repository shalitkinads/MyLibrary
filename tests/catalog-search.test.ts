import test from 'node:test';import assert from 'node:assert/strict';import {matchesBookSearch} from '../lib/catalog-search';
const book={title:'Тело помнит всё',authors:[{name:'Бессел ван дер Колк'}],editions:[{isbn:'978-5-04-099865-4'}],series:''} as any;
test('Catalog matches ISBN independently of spaces, dash styles and prefixes',()=>{for(const q of ['9785040998654','978-5-04-099865-4','ISBN 978 5 04 099865 4','978–5–04–099865–4'])assert.equal(matchesBookSearch(book,q),true,q);});
test('Catalog matches title and author words in either order',()=>{assert.equal(matchesBookSearch(book,'Колк тело'),true);assert.equal(matchesBookSearch(book,'  тело   Колк  '),true);assert.equal(matchesBookSearch(book,'помнит все'),true);assert.equal(matchesBookSearch(book,'другая книга'),false);});
