import {PGlite} from "@electric-sql/pglite";
import {readdir,readFile} from "node:fs/promises";
// Test-only PostgREST adapter. Authentication and HTTP transport are simulated;
// membership, RLS, constraints, receipts and all mutations run through the project SQL.
export async function commercialDatabase(users,workspaces,fixtures){
 const db=new PGlite();
 await db.exec("create role authenticated;create role anon;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;");
 for(const file of (await readdir("supabase/migrations")).filter(f=>f.endsWith(".sql")).sort())await db.exec(await readFile("supabase/migrations/"+file,"utf8"));
 for(const [i,w] of workspaces.entries()){
 await db.query("insert into auth.users values($1)",[users[i]]);
 await db.query("insert into gl_workspace(id,name,revision) values($1,$2,$3)",[w,"Loja "+i,fixtures[i].length]);
 await db.query("insert into gl_membership values($1,$2,$3)",[w,users[i],i?"owner":"reader"]);
 for(const r of fixtures[i])await db.query("insert into gl_record(workspace,collection,id,body,revision) values($1,$2,$3,$4,$5)",[w,r.collection,r.id,r.body,r.revision]);
 }
 const allowed=new Set(["gl_edit","gl_correct_finance","gl_finance","gl_offer","gl_purchase_return","gl_loyalty","gl_booking_record","gl_reschedule","gl_notification_save","gl_stock"]);
 return async function respond(route,url,active){
 const endpoint=url.pathname.split("/").at(-1);
 if(!["gl_record","gl_notification_state"].includes(endpoint)&&!allowed.has(endpoint))return false;
 try{
 const data=await db.transaction(async tx=>{
 await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[users[active]]);await tx.exec("set local role authenticated");
 if(endpoint==="gl_record"){
 const q=url.searchParams,eq=k=>q.get(k)?.slice(3)??null;
 return (await tx.query("select collection,id,body,revision from gl_record where workspace=$1 and revision>$2 and ($3::text is null or collection=$3) and ($4::text is null or id=$4) order by revision limit 100",[eq("workspace"),Number(q.get("revision")?.slice(3)??0),eq("collection"),eq("id")])).rows;
 }
 if(endpoint==="gl_notification_state")return (await tx.query("select seen,preferences from gl_notification_state where workspace=$1",[workspaces[active]])).rows;
 const a=route.request().postDataJSON(),args=endpoint==="gl_edit"?[a.p_workspace,a.p_operation,a.p_collection,a.p_key,a.p_expected,a.p_body]:endpoint==="gl_notification_save"?[a.w,JSON.stringify(a.ids),a.prefs]:[a.w,a.op,a.cmd];
 return (await tx.query("select public."+endpoint+"("+args.map((_,i)=>"$"+(i+1)).join(",")+") as result",args)).rows[0].result??null;
 });
 await route.fulfill({json:data});return true;
 }catch(e){await route.fulfill({status:400,json:{code:e.code??"P0001",message:e.message}});return true;}
 }
}
