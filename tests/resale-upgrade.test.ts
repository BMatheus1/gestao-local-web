import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { expect, it } from "vitest";

it("preserva no upgrade a revenda das lojas antigas e as preferências opcionais existentes", async () => {
  const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select null::uuid$$; grant usage on schema auth to authenticated;");
    const folder="supabase/migrations/";
    const latest="202612070003_optional_resale.sql";
    const prior=(await readdir(folder)).filter(file=>file.endsWith(".sql") && file<latest).sort();
    for(const file of prior) await db.exec(await readFile(folder+file,"utf8"));
    const scenarios=[
      {collection:"items",body:{price:1200},prior:{package:true},expected:true},
      {collection:"items",body:{price:1200,use:"Consumo interno"},prior:{combo:true},expected:undefined},
      {collection:"sales",body:{name:"Revenda anterior"},prior:{loyalty:true},expected:true},
      {collection:"sales",body:{contract:{type:"combo"}},prior:{combo:true},expected:undefined},
      {collection:"sales",body:{name:"Revenda anterior"},prior:{resale:false},expected:false},
    ];
    const ids=[];
    for(const row of scenarios) {
      const id=crypto.randomUUID();
      ids.push(id);
      await db.query("insert into gl_workspace(id,name) values($1,'Homologação')",[id]);
      await db.query("select gl_private.write_record($1,$2,$3,$4)",[id,row.collection,crypto.randomUUID(),row.body]);
      await db.query("select gl_private.write_record($1,'register','features',$2)",[id,{kind:"features",...row.prior}]);
    }
    await db.exec(await readFile(folder+latest,"utf8"));
    for(const [index,row] of scenarios.entries()) {
      const record=(await db.query<{body:Record<string,boolean>}>("select body from gl_record where workspace=$1 and collection='register' and id='features'",[ids[index]])).rows[0];
      expect(record.body).toMatchObject(row.prior);
      expect(record.body.resale).toBe(row.expected);
    }
  } finally {await db.close();}
}, 60000);
