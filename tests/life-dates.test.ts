import test from 'node:test';
import assert from 'node:assert/strict';
import { isLifeDate, lifeDatesInOrder, formatLifeDates } from '../lib/life-dates';
import { authorSchema } from '../lib/validation';
test('поддерживаются год и полная дата без выдуманных дня и месяца',()=>{
 for(const value of ['1891','1940','0001','9999','1891-05-15','2000-02-29'])assert.equal(isLifeDate(value),true,value);
 for(const value of ['0000','189','1891-05','1900-02-29','2024-04-31','2024-13-01','2024-00-01','2024-01-00','0000-01-01','15.05.1891','1891-5-15'])assert.equal(isLifeDate(value),false,value);
 assert.equal(formatLifeDates('1891','1940'),'1891 — 1940');
 assert.equal(formatLifeDates('1891-05-15','1940-03-10'),'15.05.1891 — 10.03.1940');
 assert.equal(formatLifeDates('1891',null),'Рождение: 1891');
 assert.equal(formatLifeDates(null,'1940'),'Смерть: 1940');
 assert.equal(formatLifeDates(null,null),'');
});
test('точность учитывается при проверке порядка; неизвестная дата остаётся необязательной',()=>{
 assert.equal(lifeDatesInOrder('1940','1891'),false);
 assert.equal(lifeDatesInOrder('1940-12-31','1940-01-01'),false);
 assert.equal(lifeDatesInOrder('1940-12-31','1940'),true);
 assert.equal(lifeDatesInOrder('1940','1940-01-01'),true);
 const base={name:'Автор',bio:'',photo:'',external_key:''};
 assert.equal(authorSchema.parse({...base,birth_date:'1891',death_date:null}).birth_date,'1891');
 assert.equal(authorSchema.parse(base).birth_date,undefined);
 assert.throws(()=>authorSchema.parse({...base,birth_date:'2000',death_date:'1999'}));
 assert.throws(()=>authorSchema.parse({...base,birth_date:'1900-02-29'}));
});
