const test=require("node:test"),assert=require("node:assert/strict");
const create=require("../reusable/intelligent-ui/core.js"),V=require("../views.js");
const noop=()=>{};
const portable=create({components:Object.fromEntries(Object.keys(V.names).map(k=>[k,noop])),exclusive:[["list","timeline"]]});
test("every Schedule-Cards component and pair matches the portable contract",()=>{
 const keys=Object.keys(V.names);
 assert.equal(keys.length,43);
 for(const a of keys)for(const b of keys){
   const rows=[[a,b]];
   assert.deepEqual(portable.layout(rows),V.layout(rows));
   for(const verb of ["before","after","beside","replace"]){
     const args=[[[a]],[[verb,verb==="replace"?a:b,verb==="replace"?b:a]]];
     assert.deepEqual(portable.edit(...args),V.edit(...args));
   }
 }
 for(const value of [null,[],[["script"]],[["constructor"]],[["__proto__"]],[["list","timeline"]],keys.slice(0,13).map(k=>[k])]){
   assert.equal(portable.layout(value),null);
 }
});
const kit=create({components:{all:noop,split:noop,list:noop},axes:{topic:x=>x.topic}});
const initial=[["all"],["list"]];
const records=()=>[{id:2,version:1,topic:"a"},{id:0,version:2,topic:"b"},{id:1,version:3,topic:"a"}];
test("reject non-atomic edits, protect snapshots, preserve filtering and display order",()=>{
 const view=kit.open(initial,records);
 const copy=view.rows();copy[0].push("list");
 assert.equal(view.change([["remove","all"],["add","html"]]),false);
 assert.deepEqual(view.rows(),initial);
 assert.deepEqual(view.buckets("topic"),[["a",2],["b",1]]);
 view.filter("topic","a");
 assert.ok(view.change([["beside","split","all"]]));
 assert.deepEqual(view.rows(),[["all","split"],["list"]]);
 assert.ok(view.undo());assert.equal(view.undo(),false);
 assert.deepEqual(view.visible().map(x=>x.id),[2,1]);
 assert.throws(()=>view.filter("secret",0));
 assert.throws(()=>view.propose([0]));
 assert.throws(()=>view.propose([1,1]));
 assert.throws(()=>kit.open(initial,()=>[...records(),...records()]).visible());
});
test("version, scope and cancellation invalidate confirmation without writing",async()=>{
 const rows=records(),view=kit.open(initial,()=>rows);
 let writes=0;
 const save=()=>{writes++;return true;};
 for(const invalidate of [p=>p.cancel(),()=>rows[0].version++,()=>view.filter("topic","a"),()=>rows.shift()]){
   const p=view.propose([1,2]);
   assert.deepEqual(p.targets.map(x=>x.id),[2,1]);
   invalidate(p);
   await assert.rejects(p.confirm(save));
 }
 assert.equal(writes,0);
});
test("retry only after failure, concurrent and stale proposals cannot double-save",async()=>{
 const view=kit.open(initial,records);
 const p=view.propose([0]),other=view.propose([1]);
 let writes=0;
 await assert.rejects(p.confirm(()=>false));
 const save=async()=>{writes++;return true;};
 const attempt=p.confirm(save);
 await assert.rejects(p.confirm(save));
 await attempt;
 await assert.rejects(p.confirm(save));
 await assert.rejects(other.confirm(save));
 assert.equal(writes,1);
});
