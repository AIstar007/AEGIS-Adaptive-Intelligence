// npm install --no-save @electric-sql/pglite@0.6.3
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const pg=new PGlite();
await pg.exec(`
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as
  'select current_setting(''app.actor'')::uuid';
grant usage on schema auth to authenticated;
`);
const sql=readFileSync('supabase/setup.sql','utf8');
await pg.exec(sql);
await pg.exec(sql);
const user=n=>'10000000-0000-0000-0000-00000000000'+n;
for(const [i,role] of ['supervisor','agent','viewer'].entries()){
 await pg.query('insert into auth.users values ($1)',[user(i)]);
 await pg.query('insert into public.aegis_members values ($1,$2)',[user(i),role]);
}
const who=n=>pg.exec("set role authenticated;set app.actor='"+user(n)+"';");
const read=async()=> (await pg.query('select * from public.aegis_tickets')).rows;
const save=(id=null,v=0,stage='Open',note='')=>pg.query(
 'select public.aegis_save($1,$2,$3,$4)',[id,v,JSON.stringify({subject:'Test',order:'A-1',priority:'Normal',stage,owner:'',due:1700000000000,amount:''}),note]);
await pg.exec('set role anon');
await assert.rejects(read());
await assert.rejects(save());
await who(1);
await save();
await assert.rejects(save(1,1,'Resolved','Done'));
await assert.rejects(pg.exec("update public.aegis_members set role='supervisor'"));
await assert.rejects(pg.exec('delete from public.aegis_tickets'));
await who(2);
assert.equal((await read()).length,1);
await assert.rejects(save());
await who(3);
assert.equal((await read()).length,0);
await assert.rejects(save());
await who(0);
await assert.rejects(save(1,0));
await assert.rejects(save(1,1,'Resolved',' '));
await save(1,1,'Resolved','Done');
assert.equal((await read())[0].events[1].actor,user(0));
await who(1);
await assert.rejects(save(1,2));
await who(0);
await save(1,2);
assert.equal((await read())[0].resolved,null);
await pg.close();
console.log('Passed role isolation, version checks, audit, resolution and reopening');
