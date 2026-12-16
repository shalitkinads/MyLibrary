import test from 'node:test';
import assert from 'node:assert/strict';
import { isLifeDate, lifeDatesInOrder, formatLifeDates, parseLifeDateInput, formatLifeDateInput } from '../lib/life-dates';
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
test('прямой ввод даты принимает привычный формат, ISO и год с прежней точностью API',()=>{
 assert.equal(parseLifeDateInput('15.05.1891'),'1891-05-15');
 assert.equal(parseLifeDateInput('1.5.1891'),'1891-05-01');
 assert.equal(parseLifeDateInput('  1891-05-15  '),'1891-05-15');
 assert.equal(parseLifeDateInput('1891'),'1891');
 assert.equal(parseLifeDateInput('29.02.2000'),'2000-02-29');
 assert.equal(parseLifeDateInput('01.01.0001'),'0001-01-01');
 assert.equal(parseLifeDateInput('31.12.9999'),'9999-12-31');
 const saved=authorSchema.parse({name:'Автор',birth_date:parseLifeDateInput('15.05.1891'),death_date:parseLifeDateInput('1940')});
 assert.equal(saved.birth_date,'1891-05-15');
 assert.equal(saved.death_date,'1940');
});
test('только очищенное поле означает неизвестную дату; незавершённый или ошибочный ввод остаётся ошибкой',()=>{
 for(const value of ['','  ','\t'])assert.equal(parseLifeDateInput(value),null);
 for(const value of ['1','189','15.05.','15.05.189','1891-05','31.04.2024','29.02.1900','00.01.1891','01.00.1891','01.13.1891','01.01.0000','не указано']){
  assert.equal(parseLifeDateInput(value),undefined,value);
 }
});
test('отображение поля сохраняет год и незавершённый черновик, точную дату показывает без селектора',()=>{
 assert.equal(formatLifeDateInput(null),'');
 assert.equal(formatLifeDateInput(undefined),'');
 assert.equal(formatLifeDateInput('1891'),'1891');
 assert.equal(formatLifeDateInput('1891-05-15'),'15.05.1891');
 assert.equal(formatLifeDateInput('15.05.'),'15.05.');
 assert.equal(formatLifeDateInput('31.02.1891'),'31.02.1891');
 for(const saved of ['0001','1891','1940-03-10','2000-02-29'])assert.equal(parseLifeDateInput(formatLifeDateInput(saved)),saved);
});
