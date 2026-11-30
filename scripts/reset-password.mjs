import pg from 'pg';
import { connectionConfig } from './connection.mjs';
if(process.argv[2]!=='--confirm'){console.error('Сбросит пароль и завершит все сеансы. Передайте --confirm, затем откройте сайт и задайте новый пароль.');process.exit(1);}
const client=new pg.Client(connectionConfig());
try{await client.connect();await client.query('BEGIN');await client.query("DELETE FROM settings WHERE key='password'");await client.query('DELETE FROM sessions');await client.query('COMMIT');console.log('Пароль сброшен. Задайте новый пароль на странице входа.');}finally{await client.end();}
