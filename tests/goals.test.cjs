const test=require("node:test"),assert=require("node:assert/strict");
const V=require("../views.js");
const items=["2026-12-20","2026-12-23","2027-01-03","2027-01-10","2027-01-17"].map((day,id)=>({day,id}));
const entries=(values,off=[])=>new Map(values.map((value,i)=>[i,{value,skip:off.includes(i)}]));
test("explicit zero counts, missing or malformed amounts never become zero",()=>{
 assert.equal(V.cents(""),null);assert.equal(V.cents("0"),0);assert.equal(V.cents("0.01"),1);
 for(const x of ["1.009","1e2","-1","1.","999999999","3元","4 2","0xFF",",","Infinity"])assert.ok(Number.isNaN(V.cents(x)));
 const a=V.scenario(items,entries(["0","0.5","0.25","-2"]));
 assert.deepEqual([a.missing,a.invalid,a.ready,a.leaders],[1,1,false,[]]);
 assert.deepEqual(V.scenario([],new Map()).leaders,[]);
 assert.throws(()=>V.scenario([...items,items[0]],new Map()));
});
test("month with most records need not have highest spend, ties and filtering use record identity",()=>{
 const prices=["600.05","98","10","20","30"];
 const a=V.scenario(items,entries(prices));
 assert.deepEqual(a.leaders,["2026-12"]);assert.equal(a.rows[0].sum,69805);
 const b=V.scenario(items,entries(prices,[0,1]));
 assert.deepEqual(b.leaders,["2027-01"]);assert.equal(b.skip,69805);
 assert.deepEqual(V.scenario(items.slice(2),entries(prices,[0,1])).rows,[b.rows[1]]);
 assert.deepEqual(V.scenario(items,entries(["0.1","0.2","0.30","0","0"])).leaders,["2026-12","2027-01"]);
});
test("distinguish expense, load and ordinary retrieval without guessing from unrelated or negated words",()=>{
 assert.ok(V.hypothesis("如果取消会员会省下多少钱"));
 assert.ok(!V.hypothesis("删除「假设」这张卡"));
 const q={tool:"search",category:"subscription"};
 assert.equal(V.goal("哪个月压力大",q),"choice");
 assert.equal(V.goal("我想算连续两个月的续费金额",q),"budget");
 for(const text of ["不用看金额","不要费用","排除价格","列出我的会员","找「会员费用」"])assert.equal(V.goal(text,q),"");
 assert.equal(V.goal("会员续费金额什么时候交",{...q,answer:"date"}),"");
 assert.equal(V.goal("会员预算",{...q,tool:"select"}),"");
 assert.equal(V.goal("旅行预算",{tool:"search"}),"");
});
test("other application can supply visible records without shipping its titles, notes or database",{
 skip:!process.env.SC_REMINDERS_MODEL
},()=>{
 const M=require(process.env.SC_REMINDERS_MODEL);
 const tasks=M.validate([...M.defaultData(),...items.map((row,i)=>({
   type:"task",id:String(i),listId:"inbox",title:"提醒"+i,date:row.day,createdAt:1,updatedAt:1,
   completedAt:i===1?2:0,deletedAt:i===2?2:0
 }))]);
 const visible=M.visible(tasks,"scheduled","2026-12-18").map(({date:day,id})=>({day,id}));
 assert.deepEqual(V.buckets(visible,"month"),[["2026-12",1],["2027-01",2]]);
 assert.deepEqual(V.filter(visible,{month:"2027-01"}).map(x=>x.id),["3","4"]);
 const values=new Map(visible.map(x=>[x.id,{value:"2.50",skip:x.id==="3"}]));
 assert.deepEqual(V.scenario(visible,values).leaders,["2026-12","2027-01"]);
});
