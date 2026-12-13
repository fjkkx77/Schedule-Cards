const test=require("node:test"),assert=require("node:assert/strict");
const {EventEmitter}=require("node:events");
const D=require("../dialogue.js"),A=require("../schedule-ai.js");
const frame=(number,ids,plan={})=>D.snapshot(number,"合成问题"+number,{plan:{terms:[],scope:"active",duration:null,summary:"本地标题",...plan}},ids.map(id=>({id})));
const frames=[frame(1,["a","b"],{category:"subscription",excludeTerms:["苹果"]}),frame(2,["b","c"]),frame(3,["d"])];
const plan=(q,text="查看",refs=frames)=>D.prepare(q,text,"2026-12-13",["工作"],refs).plan;
test("historic references select stable identities even after changing subjects",()=>{
  for(const [tool,ids] of [["union",["a","b","c"]],["intersect",["b"]],["difference",["a"]]]){
    const result=plan({tool,refs:[1,2]});
    assert.deepEqual([...result.ids],ids);
  }
  assert.deepEqual([...plan({tool:"select",position:-1,refs:[1]}).ids],["b"]);
  assert.deepEqual([...plan({tool:"resume",refs:[1]}).ids],["a","b"]);
  assert.equal(plan({tool:"search",terms:["四级"],answer:"remaining"},"还剩几天考四级").category,undefined);
});
test("scope changes re-run criteria and exclusions, resetting exhausted IDs",()=>{
  const first=frame(1,[],{category:"subscription",excludeTerms:["苹果"],ids:new Set()});
  const q=plan({tool:"refine",scope:"archived",refs:[1]},"收起来的那些呢",[first]);
  assert.equal(q.category,"subscription");assert.deepEqual(q.excludeTerms,["苹果"]);assert.equal(q.ids,undefined);
  assert.deepEqual(first.plan.ids,new Set());assert.equal(first.plan.scope,"active");
});
test("merged sets never expand to unrelated cards, even after changing scope",()=>{
  const first=frame(1,["a","b","c"],plan({tool:"union",refs:[1,2]}));
  const q=plan({tool:"refine",scope:"archived",refs:[1]},"只要归档",[first]);
  assert.deepEqual([...q.ids],["a","b","c"]);
});
test("unknown fields, fake groups and unsupported references fail closed",()=>{
  for(const q of [{tool:"search",action:"delete"},{tool:"search",terms:["伪造"]},{tool:"search",group:"不存在"},
    {tool:"search",windowText:"下周"},{tool:"resume",refs:[88]},{tool:"select",refs:[2],position:9},
    {tool:"delete",refs:[1]},{tool:"union",refs:[2,2]},{tool:"resume",refs:[1],scope:"all"}]){
    assert.throws(()=>plan(q),A.InterpretationError);
  }
});
test("date boundaries and excluded keywords use local evidence",()=>{
  const q=plan({tool:"search",windowText:"下周",group:"工作",excludeTerms:["会议"]},"下周工作分组不算会议");
  assert.deepEqual(q.dates,["2026-12-14","2026-12-20"]);
  assert.deepEqual(q.excludeTerms,["会议"]);
  const fixed=plan({tool:"refine",terms:["烫发"],refs:[2]},"不要包含烫发的");
  assert.deepEqual(fixed.terms,[]);assert.deepEqual(fixed.excludeTerms,["烫发"]);
});
test("model receives bounded references, never actual IDs, notes or dates",async t=>{
  const list=Array.from({length:20},(_,i)=>frame(i+1,["secret-id"],{dates:["2030-02-03"],note:"private-note"}));
  const topics=D.describe(list);assert.equal(topics.length,16);
  assert.doesNotMatch(JSON.stringify(topics),/private-note|secret-id|2030|本地标题/);
  topics[0].title="not-shared";
  const handler=require("../api/ai.js");
  t.mock.method(globalThis,"fetch",async (_,opts)=>{
    const payload=JSON.parse(opts.body);
    assert.match(payload.messages[0].content,/union/);
    assert.doesNotMatch(opts.body,/not-shared|private-note|secret-id/);
    assert.deepEqual(JSON.parse(payload.messages.at(-1).content).topics,D.describe(list));
    return Response.json({choices:[{message:{content:'{"read":{"tool":"resume","refs":[20]}}'}}]});
  });
  const res=new EventEmitter();res.setHeader=()=>{};res.status=n=>{res.code=n;return res};res.json=data=>{res.reply=data};
  await handler({method:"POST",headers:{"content-type":"application/json",authorization:"Bearer sk-synthetic-test"},
    body:{task:"plan",text:"前一批呢",topics}},res);
  assert.equal(res.code,200);assert.equal(res.reply.read.tool,"resume");
});
test("real evaluation fixture holds 100 unique synthetic prompts",()=>{
  const data=require("./dialogue.cases.cjs");
  assert.equal(new Set(data.map(row=>row.text)).size,100);
});
