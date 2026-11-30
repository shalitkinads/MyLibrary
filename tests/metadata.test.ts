import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lookup,metadata} from '../lib/metadata';
const realFetch=globalThis.fetch;
function responses(routes:Record<string,unknown|number>){
 globalThis.fetch=async(input)=>{
  const url=String(input);const value=routes[new URL(url).pathname];
  if(value===undefined)throw new Error('Unexpected request '+url);
  return typeof value==='number'?new Response('',{status:value}):Response.json(value);
 };
}
test('ISBN absent in Open Library is an empty result, not a service outage',async()=>{
 responses({'/isbn/9785040998654.json':404});
 try{assert.deepEqual(await lookup('978-5-04-099865-4'),[]);}finally{globalThis.fetch=realFetch;}
});
test('Russian edition title and authors survive an empty work author list',async()=>{
 responses({'/works/OL1W.json':{title:'The Body Keeps the Score',authors:[],first_publish_date:'2014'},'/books/OL2M.json':{key:'/books/OL2M',title:'Тело помнит всё',authors:[{key:'/authors/OL3A'}],publishers:['Бомбора'],publish_date:'2020',isbn_13:['9785040998654'],covers:[-1]},'/authors/OL3A.json':{name:'Бессел ван дер Колк'}});
 try{const data=await metadata('/works/OL1W','/books/OL2M');assert.equal(data.title,'Тело помнит всё');assert.deepEqual(data.authors,['Бессел ван дер Колк']);assert.equal(data.original_year,'2014');assert.equal(data.edition?.year,'2020');assert.equal(data.edition?.cover,'');}finally{globalThis.fetch=realFetch;}
});
test('Missing work and author do not discard available edition fields',async()=>{
 responses({'/works/OL1W.json':404,'/books/OL2M.json':{key:'/books/OL2M',title:'Издание без связанного произведения',authors:[{key:'/authors/OL3A'}],publishers:['Издательство'],publish_date:'2020',isbn_13:['9785040998654']},'/authors/OL3A.json':404});
 try{const data=await metadata('/works/OL1W','/books/OL2M');assert.equal(data.title,'Издание без связанного произведения');assert.equal(data.edition?.publisher,'Издательство');assert.equal(data.original_year,'');assert.ok(data.warnings.length);}finally{globalThis.fetch=realFetch;}
});
test('Real service errors stay distinct from ISBN not found',async()=>{
 responses({'/isbn/9785040998654.json':503});
 try{await assert.rejects(lookup('9785040998654'),(e:any)=>e.status===502);}finally{globalThis.fetch=realFetch;}
});
test('Metadata rejects malformed work keys even with a valid edition',async()=>{
 try{await assert.rejects(metadata('/invalid','/books/OL2M'),(e:any)=>e.status===400);}finally{globalThis.fetch=realFetch;}
});
test('ISBN accepts prefixes and printed Unicode dashes without treating titles as ISBN',async()=>{
 const {normalizeIsbn}=await import('../lib/isbn');
 assert.equal(normalizeIsbn('ISBN 978–5–04–099865–4'),'9785040998654');
 assert.equal(normalizeIsbn('ISBN-10: 0-14-032872-6'),'0140328726');
 assert.equal(normalizeIsbn('1984'),null);
 assert.equal(normalizeIsbn('Тело помнит всё'),null);
});
