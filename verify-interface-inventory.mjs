import ts from "typescript";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const tags=new Set(["Link","NavLink","a","ActionLink","Button","button","input","select","textarea","details","summary","form","dialog"]);
const counts=new Map(), links=[];
function visitFile(path){
  const source=ts.createSourceFile(path,readFileSync(path,"utf8"),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  function walk(node){
    if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
      const tag=node.tagName.getText(source);
      if(tags.has(tag))counts.set(tag,(counts.get(tag)??0)+1);
      if(["Link","NavLink","a"].includes(tag) && !node.attributes.properties.some(p=>p.name?.getText(source)==="className")){
        const line=source.getLineAndCharacterOfPosition(node.getStart()).line+1;
        links.push(path+":"+line+"  "+node.getText(source).replace(/\s+/g," ").slice(0,125));
      }
    }
    ts.forEachChild(node,walk);
  }
  walk(source);
}
function visitDir(path){
  for(const e of readdirSync(path,{withFileTypes:true})){
    const file=join(path,e.name);
    if(e.isDirectory())visitDir(file);
    else if(file.endsWith(".tsx"))visitFile(file);
  }
}
visitDir("src");
console.table(Object.fromEntries([...counts].sort()));
console.log("Links para revisão pelo contexto do componente:");
console.log(links.join("\n"));
