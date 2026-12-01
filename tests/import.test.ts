import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { mapColor, parseWorkbook } from '../lib/import';
import { duplicateKey, bookSchema } from '../lib/validation';
test('четыре цвета преобразуются в наличие и чтение, включая исправленные белый и светло-зелёный',()=>{
 assert.deepEqual(mapColor(),{reading:'unread',status:'wanted'});
 assert.deepEqual(mapColor('FFFFFFFF'),{reading:'unread',status:'wanted'});
 assert.deepEqual(mapColor('FF9FC5E8'),{reading:'unread',status:'owned'});
 assert.deepEqual(mapColor('FFA4C2F4'),{reading:'unread',status:'owned'});
 assert.deepEqual(mapColor('FFD9EAD3'),{reading:'read',status:'wanted'});
 assert.deepEqual(mapColor('FF6AA84F'),{reading:'read',status:'owned'});
 assert.deepEqual(mapColor('FFFF0000'),{reading:'unknown',status:'unknown'});
});
test('разбор сохраняет темы, заметки, оригинальный год, неполные строки и вопросы по дублям',async()=>{
 const w=new ExcelJS.Workbook();const s=w.addWorksheet('Психология детей');
 s.addRow(['Автор','Название','Год издания оригинал','Страна','Об авторе','Раздел']);
 s.addRow(['Автор А.','Книга',1976,'СССР','Биография','Психология','Заметка']);
 s.getCell('B2').fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFD9EAD3'}};
 s.getCell('A2').fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFD9EAD3'}};
 s.addRow(['А. Автор','Книга',1976]);
 s.addRow(['','Статья без автора','','','','','прочитана статья']);
 s.addRow(['Автор без книги']);
 s.addRow([]);s.getCell('L6').value='Отдельная заметка';
 const rows=await parseWorkbook(Buffer.from(await w.xlsx.writeBuffer()));
 assert.equal(rows.length,5);assert.equal(rows[0].original_year,'1976');assert.equal(rows[0].reading,'read');assert.equal(rows[0].status,'wanted');assert.equal(rows[0].notes,'Заметка');
 assert.deepEqual(rows[0].themes,['Психология детей','Психология']);assert.equal(rows[1].duplicateOf,rows[0].key);
 assert.ok(rows[2].warnings.some(w=>w.includes('автор')));assert.ok(rows[3].warnings.length);assert.equal(rows[4].notes,'Отдельная заметка');
 assert.ok(!JSON.stringify(rows).includes('D9EAD3'));assert.ok(!('year' in rows[0]));
});
test('неоднозначная заливка требует ручного выбора',async()=>{
 const w=new ExcelJS.Workbook();const s=w.addWorksheet('Проза');s.addRow(['И. Автор','Книга']);
 s.getCell('A1').fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF6AA84F'}};s.getCell('B1').fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF9FC5E8'}};
 const [row]=await parseWorkbook(Buffer.from(await w.xlsx.writeBuffer()));assert.equal(row.status,'unknown');assert.ok(row.warnings.length);
});
test('порядок имени и пробелы не мешают предложить дубль, издания не смешиваются с произведением',()=>{
 assert.equal(duplicateKey(' Жизнь  гейши ',['Автор А.']),duplicateKey('жизнь гейши',['А. Автор']));
 const b=bookSchema.parse({title:'Книга',authors:['Автор'],genres:[],themes:[],reading:'read',editions:[{status:'owned',publisher:'Первый'},{status:'wanted',publisher:'Второй'}]});
 assert.equal(b.editions.length,2);assert.equal(b.reading,'read');assert.equal(b.editions[0].status,'owned');assert.equal(b.editions[1].status,'wanted');
 assert.throws(()=>bookSchema.parse({...b,cover:'javascript:alert(1)'}));
});
