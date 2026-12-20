const test=require("node:test"),assert=require("node:assert/strict");
const A=require("../schedule-ai"),V=require("../views"),D=require("../dialogue");
const request={tool:"search",category:"subscription",presentation:"count"};
test("display negatives never remove records, quoted exclusions still do",()=>{
 for(const phrase of ["不看花费，只查会员数量","不看金额，只看会员数量","不要图表，只看会员数量","不用清单，会员有多少个"]){
  const {plan}=D.prepare({...request,excludeTerms:[phrase.split("，")[0].slice(2)]},phrase,"2026-12-20",[],[]);
  assert.deepEqual(plan.excludeTerms,[]);
  assert.equal(V.goal(phrase,request),"");
 }
 assert.deepEqual(D.prepare(request,"会员不包含烫发","2026-12-20",[],[]).plan.excludeTerms,["烫发"]);
 assert.deepEqual(D.prepare({...request,excludeTerms:["花费"]},"会员里排除标题含「花费」的卡","2026-12-20",[],[]).plan.excludeTerms,["花费"]);
});
test("classification uses evidence and keeps candidates out of confirmed totals",()=>{
 for(const title of ["会员大会","会员卡注销","爱奇艺VIP","ChatGPT Plus","网盘自动扣款","京东PLUS","健身年卡"])assert.equal(A.subscriptionKind({title}),"maybe",title);
 assert.equal(A.subscriptionKind({title:"优酷会员花费"}),"yes");
 assert.equal(A.subscriptionKind({title:"英语考试"}),"no");
});
test("count, budget and explicit layout choices take precedence over default widgets",()=>{
 const both=V.pair("本月和下月","2026-12-20");
 for(const q of ["只告诉我本月和下月会员到期一共多少个，不要图表","不看花费，只查会员数量"]){
  const d=V.decide(q,request,[["total"],["compare"],["budget"]],both);
  assert.ok(d.count);assert.equal(d.rows,null);
 }
 assert.deepEqual(V.decide("只看会员续费金额，不要清单也不要数量对比",{...request,presentation:"list"},[["budget"]]).rows,[["budget"]]);
 assert.equal(A.subscriptionKind({title:"提醒 · 苹果会员"}),"no");
 assert.equal(A.presentationRequest("排除「不要图表」").omit.size,0);
});
test("task dates use calendar days and report collisions, impossible slots and duplicates",()=>{
 const events=[{id:1,title:"考试",date:"2028-03-01",time:"10:00"},{id:2,title:"约会",date:"2028-02-29",time:"10:00"}];
 const plan=o=>V.arrange(events.slice(0,1),events,{today:"2028-02-27",kind:"study",amount:1,...o});
 assert.deepEqual(plan({rounds:2,avoid:true}).map(e=>e.date),["2028-02-28","2028-02-27"]);
 assert.match(plan({kind:"move",amount:-1})[0].conflict,/时刻/);
 assert.match(plan({avoid:true,blocked:["2028-02-27","2028-02-28"]})[0].error,/日期/);
 assert.throws(()=>plan({kind:"move",amount:0}));
 assert.throws(()=>plan({kind:"study",amount:0.5}));
 const reminder=plan({kind:"remind"})[0];
 assert.match(V.arrange([events[0]],[reminder],{kind:"remind",today:"2028-02-27",amount:1})[0].error,/重复/);
 assert.equal(V.workflow("把这批都往后推30天").days,30);
 assert.equal(V.workflow("不要批量提前3天"),null);
 assert.equal(V.workflow("查找「安排复习」"),null);
});
test("partial reads are provisional and isolated from incomplete or mixed commands",async()=>{
 const q={tool:"search",category:"subscription"};
 const partial='{"read":'+JSON.stringify(q)+',';
 assert.equal(V.earlyRead(partial.slice(0,-1)),undefined);
 assert.deepEqual(V.earlyRead(partial),q);
 assert.deepEqual(V.preview(partial+'"rows":[["total"],'),[["total"]]);
 assert.equal(V.earlyRead('{"read":{"tool":"select"},'),undefined);
 const chunk="data: "+JSON.stringify({choices:[{delta:{content:partial}}]})+"\n";
 let seen;
 await assert.rejects(V.readStream(new Response(chunk).body,()=>{},x=>seen=x));
 assert.deepEqual(seen,q);
});
