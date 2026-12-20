const test=require("node:test"),assert=require("node:assert/strict");
const A=require("../schedule-ai"),D=require("../dialogue"),V=require("../views");

test("recover only a fully accounted for request without inventing scope",()=>{
 for(const text of ["我每月会员支出不要超过200元","每个月的会员预算控制在两百元以内","我想控制一下每个月的会员支出，尽量不要超过200元"]){
  assert.equal(V.ceiling(text),20000);assert.equal(V.canonicalRead(text).category,"subscription");
 }
 assert.deepEqual(V.canonicalRead("帮我排个考试复习计划").terms,["考试"]);
 for(const text of ["给英语考试安排复习","不要给考试安排复习","只看苹果会员每月预算200元","下个月所有会员支出不要超过200元","每月会员预算不超过200元，去掉苹果","查找「每月会员预算200元」","只看归档会员每月预算200元","每月预算200元，会员不超过100元"])assert.equal(V.canonicalRead(text),undefined,text);
});
test("literal evidence, study constraints and ordinals are independent of query windows",()=>{
 const source="给本月的考试安排复习，避开周末，每门复习三次，每天最多两次，间隔一天";
 const job=V.workflow(source),s=V.querySource(source,job);
 assert.deepEqual([job.rounds,job.limit,job.gap,job.weekdays],[3,2,1,true]);
 assert.equal(D.prepare({tool:"search",terms:["考试"],presentation:"list"},s,"2026-12-18",[],[]).plan.dates[1],"2026-12-31");
 assert.deepEqual(V.arrange([{id:"a",title:"考试",date:"2026-12-28"}],[],{...job,today:"2026-12-01",amount:1}).map(e=>e.date),["2026-12-25","2026-12-23","2026-12-21"]);
 const cards=["数学考试","英语考试","缴费"].map((title,id)=>({title,id}));
 const pick=text=>V.targets(cards,V.workflow(text)).map(e=>e.id);
 assert.deepEqual(pick("把这些日程都提前3天，除了英语考试"),[0,2]);
 assert.deepEqual(pick("只给前两项提前三天加个提醒"),[0,1]);
 assert.deepEqual(pick("只给前五项提前三天加个提醒"),[]);
 assert.deepEqual(pick("把这些日程都提前3天，除了物理考试"),[]);
 assert.equal(V.workflow("查一下英语考试",{action:"study",quote:"排复习计划"}),null);
 assert.equal(V.workflow("不要把这些考试往前挪一天",{action:"move",quote:"往前挪一天"}),null);
 assert.equal(A.presentationRequest("会员里排除标题包含不看钱的卡片",[{field:"money",mode:"omit",quote:"不看钱"}]).omit.size,0);
});
test("budget amounts respect boundaries and don't infer missing values",()=>{
 assert.deepEqual(V.threshold("五十块以下的就先不用管了"),{op:"超过",cents:5000});
 assert.deepEqual(V.threshold("只看不超过50.05元的会员"),{op:"不超过",cents:5005});
 for(const s of ["总预算200元","每月会员预算一百五元","每月会员预算200元不含50元的","每月会员不要超过3项"])assert.equal(V.ceiling(s),undefined);
});

test("layout language cannot refer to previous cards or trigger an unrelated task",()=>{
 assert.equal(V.workflow("帮我做个考试倒计时工具，最近考试放上面，下方放考试列表和安排复习的表单"),null);
 assert.equal(V.workflow("给上面几项考试安排复习").prior,true);
 assert.equal(V.workflow("给考试安排复习，周末不要排").weekdays,true);
 assert.equal(V.workflow("给考试提前一天晚上八点半提醒我").time,"20:30");
 assert.ok(V.workflow("给考试提前一天25:20提醒我").problem);
 assert.ok(V.workflow("给考试提前两小时提醒我").problem);
});
const q={tool:"search",category:"subscription",presentation:"count"};
test("negative display constraints never change membership of the result set",()=>{
 for(const s of ["不用算钱，只统计会员有几项","我只想看下个月会员的数量，不要算钱","别报价格，会员有几条","不看花费，只查会员数量","不要对比金额，只要列出会员"]){
  const {plan}=D.prepare(q,s,"2026-12-20",[],[]);
  assert.deepEqual(plan.excludeTerms,[],s);
  const x=V.decide(s,q,[["compare"],["budget"],["list"]]);
  assert.equal(x.rows,null,s);
 }
 assert.deepEqual(D.prepare({...q,excludeTerms:["钱"]},"不算钱，会员里去掉标题包含「钱」的记录","2026-12-20",[],[]).plan.excludeTerms,["钱"]);
});
test("negative, hypothetical and quoted tasks never initiate a preview",()=>{
 for(const s of ["别给考试安排复习","不用提醒我","这批不要提前三天","如果这些都顺延一周呢","查找「给考试安排复习」"])assert.equal(V.workflow(s),null,s);
});
test("content about a plan is not enough to infer an active plan",()=>{
 for(const title of ["会员退款","优酷会员已取消","续费失败处理","会员交流群","会员生日","会员大会","VIP资格已失效"])assert.equal(A.subscriptionKind({title}),"maybe",title);
 assert.equal(A.subscriptionKind({title:"优酷会员",note:"已关闭自动续费，手动续费"}),"yes");
});
test("calendar arithmetic respects weeks, leap years, end-of-month and fixed days",()=>{
 const e={id:"x",title:"续费",date:"2028-01-31"};
 for(const [text,date] of [["这些会员统一延后一个月","2028-02-29"],["把下个月所有会员都顺延两周","2028-02-14"],["这些会员全都往后推30天","2028-03-01"],["这些推迟一星期","2028-02-07"],["这些会员提前一个月","2027-12-31"]]){
  const job=V.workflow(text);assert.equal(job?.kind,"move",text);
  assert.equal(V.arrange([e],[e],{kind:"move",unit:job.unit,amount:job.days,today:"2027-01-01"})[0].date,date);
 }
});
test("relative time never proposes a reminder for an elapsed instant",()=>{
 const ev={id:1,title:"缴费",date:"2026-12-21"};
 const plan=time=>V.arrange([ev],[ev],{today:"2026-12-20",now:"12:00",kind:"remind",amount:1,time})[0];
 assert.ok(plan("08:00").error);assert.equal(plan("13:00").error,"");
});
