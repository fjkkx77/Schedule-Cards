const test=require("node:test"),assert=require("node:assert/strict"),{EventEmitter}=require("events");
const V=require("../views.js"),D=require("../dialogue.js");
test("unsupported components and malformed edits fail atomically",()=>{
 const before=[["total","next"],["list"]];
 for(const bad of [null,[],[[]],[["script"]],[["constructor"]],[["list"],["timeline"]],[["list","total","next"]],[["next"],["next"]],Array(20).fill(["total"]),[[{html:"x"}]]])assert.equal(V.layout(bad),null);
 for(const bad of [[["replace","list","peak"],["remove","unknown"]],[["beside","list","next"]],[["remove","list","next"]],[["move","total","next"]],[["before","total","total"]]])assert.equal(V.edit(before,bad),null);
 assert.deepEqual(before,[["total","next"],["list"]]);
 assert.deepEqual(V.edit(before,[["replace","list","timeline"],["after","calendar","timeline"]]),[["total","next"],["timeline"],["calendar"]]);
});
test("two adjacent months keep leap days, empty groups, year boundaries and zero baselines",()=>{
 const pair=V.pair("对比本月和下个月","2028-01-21");
 assert.deepEqual(pair.dates,["2028-01-01","2028-02-29"]);
 assert.deepEqual(V.buckets([],"month",pair.dates),[["2028-01",0],["2028-02",0]]);
 assert.deepEqual(V.pair("这个月与下月","2026-12-18").dates,["2026-12-01","2027-01-31"]);
});
test("generated cases: 200 bounded read plans plus 100 linked views, independent edits, follow-ups and invalid actions",()=>{
 const items=Array.from({length:130},(_,i)=>({id:String(i),day:V.shift("2026-12-01",i),time:i%2?"08:00":"",group:i%3?"学习":"工作",status:i%5?"正数":"倒数"}));
 const kinds=["bars","line","ring","table","heat"],axes=Object.keys(V.axes),metrics=["total","peak","summary","next"];
 const layouts=new Set();
 for(let i=1;i<=100;i++){
   for(const prefix of ["未来","过去"]){
     const period=prefix+i+"天";
     const {plan}=D.prepare({tool:"search",windowText:period,presentation:"list"},period+"的日程","2026-12-18",[],[]);
     assert.deepEqual(plan.dates,["2026-12-18",V.shift("2026-12-18",prefix==="过去"?-i:i)].sort());
   }
   const axis=axes[i%axes.length],id=kinds[i%kinds.length]+"."+axis,metric=metrics[Math.floor(i/30)];
   const rows=V.layout([[metric],[id],["list"]]);assert.ok(rows);layouts.add(JSON.stringify(rows));
   const next=V.edit(rows,[["before","calendar",id],["beside",metric,"calendar"],["replace","list","timeline"]]);
   assert.deepEqual(next,[["calendar",metric],[id],["timeline"]]);
   assert.equal(V.edit(rows,[["add","delete"+i]]),null);
   const bins=V.buckets(items,axis);
   assert.equal(bins.reduce((s,b)=>s+b[1],0),items.length);
   const [val,n]=bins[i%bins.length],shown=V.filter(items,{[axis]:val});
   assert.equal(shown.length,n);
   assert.equal(V.filter(items,{[axis]:val},axis).length,130);
   const frame=D.snapshot(1,"日程",{plan:{scope:"active",terms:[],summary:"日程"}},shown);
   const {plan}=D.prepare({tool:"select",refs:[1],position:1,answer:"date"},"第一张哪天","2026-12-18",[],[frame]);
   assert.deepEqual([...plan.ids],[shown[0].id]);
 }
 assert.equal(layouts.size,100);
});
test("only validated layout tokens leave browser via UI metadata and legacy clients keep prior contract",async t=>{
 const handler=require("../api/ai.js");
 let body;
 t.mock.method(globalThis,"fetch",async(_,opts)=>{
   body=JSON.parse(opts.body);
   return Response.json({choices:[{message:{content:'{"edit":[["add","next"]]}'}}]});
 });
 for(const args of [{},{uiVersion:1,currentRows:[["private title"]]},{uiVersion:1,currentRows:[["total"],["bars.month"]]}]){
   const res=new EventEmitter();res.setHeader=()=>{};res.status=n=>{res.code=n;return res};res.json=data=>{res.data=data};
   await handler({method:"POST",headers:{"content-type":"application/json",authorization:"Bearer sk-synthetic-test"},
    body:{task:"plan",text:"加上最近日程",...args}},res);
   assert.equal(res.code,200);
   assert.equal(body.messages[0].content.includes("currentRows"),!!args.uiVersion);
   assert.doesNotMatch(JSON.stringify(body),/private title/);
   assert.deepEqual(JSON.parse(body.messages.at(-1).content).currentRows,args.uiVersion?V.layout(args.currentRows):undefined);
 }
});

test("stream boundaries, corrupted and interrupted plans never yield executable partial output",async()=>{
 const rows=[["total","next"],["calendar"],["list"]];
 const plan={rows,read:{presentation:"list",terms:["复习"]}};
 const messages=[...JSON.stringify(plan)].map(content=>({choices:[{delta:{content}}]}));
 const ss=messages.map(m=>"data: "+JSON.stringify(m)+"\r\n\r\n").join("")+'data: {"choices":[{"finish_reason":"stop"}]}\n\n';
 const data=new TextEncoder().encode(ss+"data: [DONE]\n\n");
 const seen=[];
 const parsed=await V.readStream(new ReadableStream({start(c){
   for(const byte of data)c.enqueue(Uint8Array.of(byte));
   c.close();
 }}),r=>seen.push(r.length));
 assert.deepEqual(parsed,plan);assert.deepEqual(seen,[1,2,3]);
 assert.equal(V.preview('{"rows":[["delete"],'),null);
 for(const partial of [ss,ss.slice(0,100),"data: [DONE]\n",ss.replace("stop","length")+"data: [DONE]\n"])
   await assert.rejects(V.readStream(new Response(partial).body,()=>{}));
});

test("planning via server streams the JSON reply without leaking card metadata",async t=>{
 const handler=require("../api/ai.js");
 const {Writable}=require("node:stream");
 const data='data: {"choices":[{"delta":{"content":"{}"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
 let text="",sent;
 t.mock.method(globalThis,"fetch",async(_,opts)=>{
   sent=JSON.parse(opts.body);
   return new Response(data,{headers:{"Content-Type":"text/event-stream"}});
 });
 const res=new Writable({write(chunk,encoding,cb){text+=chunk;cb();}});
 res.setHeader=()=>{};
 await handler({method:"POST",headers:{"content-type":"application/json",authorization:"Bearer sk-synthetic-test"},
   body:{task:"plan",uiVersion:1,currentRows:[["compare"]],previewStream:true,text:"对比本月和下月",secret:"private-note"}},res);
 assert.equal(sent.stream,true);assert.equal(sent.response_format.type,"json_object");
 assert.doesNotMatch(JSON.stringify(sent),/private-note/);
 assert.equal(res.statusCode,200);assert.equal(text,data);
});
