const {test} = require("node:test");
const assert = require("node:assert/strict");
const {EventEmitter} = require("node:events");
const ai = require("../schedule-ai.js");

const today = "2026-12-07";
const membership = "我的优酷会员还有30天到期";

test("one clear deadline produces a complete, unconfirmed countdown draft", () => {
  assert.deepEqual(ai.localDeadline(membership, today), {
    source: membership, title: "优酷会员到期", date: "2027-01-07",
    time: "", group: "", mode: "down", warnings: [], excl: true, fromDays: true
  });
  for(const [source, title, date] of [
    ["优酷会员，还剩 三十天就要到期。", "优酷会员到期", "2027-01-07"],
    ["我的云空间 ３０ 天之后失效", "云空间失效", "2027-01-06"],
    ["两周后，驾照到期", "驾照到期", "2026-12-21"],
    ["还有2个星期报销截止", "报销截止", "2026-12-21"],
    ["距离租约结束还有30天", "租约结束", "2027-01-06"],
    ["记录：优惠券还有0天到期", "优惠券到期", today],
    ["保险还要两天才会到期", "保险到期", "2026-12-09"],
    ["我的套餐B2还有30天到期", "套餐B2到期", "2027-01-06"],
    ["套餐B2 30天后到期", "套餐B2到期", "2027-01-06"]
  ]){
    const draft = ai.localDeadline(source, today);
    assert.deepEqual([draft?.title, draft?.date], [title, date], source);
  }
  assert.equal(ai.localDeadline("会员还有两天到期", "2028-02-28").date, "2028-03-02");
  assert.equal(ai.localDeadline(membership, today, ["工作","订阅"]).group, "订阅");
});

test("questions, actions and imprecise or compound dates skip local draft creation", () => {
  for(const source of [
    "优酷会员还有30天到期吗？", "哪些会员30天后到期", "我想查看优酷会员30天后到期",
    "筛选30天内到期的订阅", "取消优酷会员30天后到期", "优酷会员原本还有30天到期",
    "优酷会员没有30天到期", "优酷会员30天后不会到期", "优酷会员还有不到30天到期",
    "网盘还有1.5天到期", "网盘三点五天后到期", "网盘还剩三点五天后到期", "网盘-1天后到期", "网盘还有3651天到期",
    "优酷会员还有30天左右到期", "优酷会员30天后到期提前3天提醒我",
    "优酷会员还有30天到期，网盘还有10天到期", "还有30天到期",
    "报销还有30天到期，归到工作分组", "网盘还有30天到期，并且不含到期当天",
    "今晚九点交报告", "12月20日交报告", "今天开始累计跑步"
  ]){
    assert.equal(ai.localDeadline(source, today), null, source);
  }
  assert.equal(ai.localDeadline("通知".repeat(3000), today), null);
});

test("source-supported model drafts can recover remaining days without accepting truncated numbers", () => {
  const source = "请记录：" + membership + "，放进订阅分组";
  const draft = dateText => ai.drafts({events:[{source, title:"优酷会员", dateText, group:"订阅"}]}, source, today, ["订阅"])[0];
  for(const dateText of ["还有30天到期", "还有30天", "30天到期", "30天"]){
    assert.equal(draft(dateText).date, "2027-01-07", dateText);
    assert.equal(draft(dateText).group, "订阅");
  }
  for(const dateText of ["0天", "5天", "30天后", "2027-01-06"]){
    assert.equal(draft(dateText).date, "", dateText);
  }
  const after = "报销30天后截止，放进工作分组";
  assert.equal(ai.drafts({events:[{source:after,title:"报销",dateText:"0天后"}]}, after, today, [])[0].date, "");
  assert.equal(ai.drafts({events:[{source,title:"优酷会员续费",dateText:"还有30天"}]}, source, today, []).length, 0);
});

test("the model can assemble a title from verified phrases around the date", () => {
  const title = "优酷会员到期";
  const input = {source:membership, title, titleParts:["优酷会员", "到期"], dateText:"还有30天到期"};
  const drafts = item => ai.drafts({events:[item]}, membership, today, []);
  assert.deepEqual(drafts(input).map(item => [item.title,item.date]), [[title,"2027-01-07"]]);
  assert.deepEqual(drafts({...input,title:"优酷会员续费"}), []);
  assert.deepEqual(drafts({...input,title:"到期优酷会员",titleParts:["到期","优酷会员"]}), []);
  assert.deepEqual(drafts({...input, title:"优酷会员会员",titleParts:["优酷会员","会员"]}), []);
});

test("subscription drafts choose the existing group and preserve the number or date the user provided", () => {
  const source = "我的有优酷会员还有30天到期";
  const make = (text, dateText, extras = {}, groups = ["学习","订阅"]) =>
    ai.drafts({events:[{source:text,title:"优酷会员",dateText,...extras}]}, text, today, groups)[0];
  const screenshot = make(source,"还有30天到期");
  assert.deepEqual([screenshot.date,screenshot.excl,screenshot.fromDays,screenshot.group], ["2027-01-07",true,true,"订阅"]);
  const absolute = make("优酷会员12月20日到期","12月20日");
  assert.deepEqual([absolute.date,absolute.excl,absolute.fromDays], ["2026-12-20",true,false]);
  const after = make("优酷会员30天后到期","30天后");
  assert.deepEqual([after.date,after.excl,after.fromDays], ["2027-01-06",true,false]);
  const remaining = make("优酷会员的有效期只剩30天了","有效期只剩30天了",{
    category:"subscription", offset:{durationText:"30天",direction:"after",basis:"remaining"}
  });
  assert.deepEqual([remaining.date,remaining.excl,remaining.fromDays], ["2027-01-07",true,true]);
  const calendar = make("优酷会员还有30天到期，按日历算，放进工作分组","还有30天到期",{group:"工作"},["工作","订阅"]);
  assert.deepEqual([calendar.date,calendar.excl,calendar.group], ["2027-01-06",false,"工作"]);
  const ambiguous = make(source,"还有30天到期",{},["订阅","会员"]);
  assert.equal(ambiguous.group, "");
  assert.equal(make(source,"还有30天到期",{},["工作"]).group, "");
});

test("model grouping and optional fields produce grounded values for the same form actions", () => {
  const event = "12月20日交报告，放进工作分组，用紫色并置顶，备注保留纸质版";
  const make = (text, fields = {}, groups = ["工作","学习"]) =>
    ai.drafts({events:[{source:text,title:"交报告",dateText:"12月20日",...fields}]}, text, today, groups)[0];
  const explicit = make(event,{group:"工作",color:"purple",colorText:"用紫色",pinText:"置顶",note:"保留纸质版"});
  assert.deepEqual([explicit.group,explicit.color,explicit.pinned,explicit.note], ["工作","purple",true,"保留纸质版"]);
  const invented = make(event,{group:"未出现",color:"green",colorText:"用紫色",pinText:"排第一",note:"明天交"});
  assert.deepEqual([invented.group,invented.groupIssue,invented.color,invented.pinned,invented.note], ["",true,"",false,""]);
  const optedOut = make("12月20日交报告，不分组",{groupHints:["工作"]});
  assert.equal(optedOut.group, "");
  const inferred = make("12月20日交报告",{groupHints:["课程","学习"]},["工作","上课学习"]);
  assert.equal(inferred.group, "上课学习");
  assert.equal(make("12月20日交报告",{group:"学习"}).group, "学习");
  const newGroup = make("12月20日交报告，放进新建名为课程的分组",{group:"课程",groupInstruction:"新建名为课程的分组"},["课程资料"]);
  assert.deepEqual([newGroup.group,newGroup.createGroup], ["课程",true]);
  const subscription = {source:membership,title:"优酷会员",subject:"优酷会员",dateText:"还有30天到期"};
  const history = [{title:"上次优酷会员到期",group:"常用软件"}];
  assert.equal(ai.drafts({events:[subscription]},membership,today,["常用软件","订阅"],history)[0].group, "常用软件");
});

test("the model can interpret a less direct phrase while the browser verifies the amount and computes the date", () => {
  const source = "留给我交报告的时间只剩三周了";
  const dateText = "时间只剩三周了";
  const offset = {durationText:"三周", direction:"after"};
  const draft = (item = {}, text = source) =>
    ai.drafts({events:[{source:text,title:"交报告",dateText,offset,...item}]}, text, today, [])[0];
  assert.equal(draft().date, "2026-12-28");
  assert.deepEqual(draft().warnings, ["请核对根据原文推算的日期"]);
  assert.equal(draft({offset:{...offset,durationText:"两周"}}).date, "");
  assert.equal(draft({offset:{...offset,durationText:"三周以后"}}).date, "");
  assert.equal(draft({dateText:"交报告"}).date, "");
  assert.equal(draft({dateText:"时间只剩13周了",offset:{...offset,durationText:"3周"}}, "留给我交报告的时间只剩13周了").date, "");
  assert.equal(draft({dateText:"时间只剩三周到四周"}, "交报告的时间只剩三周到四周").date, "");
  const before = "交报告是在距今天三周之前";
  assert.equal(draft({dateText:"距今天三周之前",offset:{...offset,direction:"before"}}, before).date, "2026-11-16");
  assert.equal(draft({dateText:"距今天三周之前",offset}, before).date, "");
  const clear = "交报告还有三周截止";
  const explicit = draft({dateText:"还有三周截止",offset:{...offset,direction:"before"}}, clear);
  assert.equal(explicit.date, "2026-12-28");
  assert.deepEqual(explicit.warnings, []);
});

test("a question about a named countdown looks up the event instead of using the question as a filter", () => {
  const input = "我的Codex还有几天到期";
  for(const query of [
    {answer:"remaining", state:"due", terms:["Codex"]},
    {state:"due", terms:["Codex"], durationText:"几天"},
    {state:"due", terms:["Codex"], rangeText:"还有几天"}
  ]){
    const command = {intent:"query", query};
    assert.equal(ai.intent(command, input), "query");
    const plan = ai.query(command, input, today, []);
    assert.deepEqual([plan?.answer,plan?.state,plan?.terms,plan?.duration,plan?.dates],
      ["remaining","due",["Codex"],null,null]);
  }
  const renewal = "啥时候要续我的网盘会员";
  const plan = ai.query({query:{answer:"remaining",terms:["网盘会员"]}}, renewal, today, []);
  assert.equal(plan?.answer, "remaining");
  assert.equal(ai.query({query:{answer:"remaining"}}, input, today, []), null);
  assert.throws(() => ai.query({query:{answer:"remaining",terms:["Claude"]}}, input, today, []));
  assert.equal(ai.query({query:{answer:"remaining",terms:["Codex"],unsupported:true}}, input, today, []), null);
});

test("named date questions distinguish latest records and aggregate searches", () => {
  const lookup = {query:{terms:["烫发"]}};
  assert.equal(ai.query(lookup,"我上回烫发是什么时候",today,[]).answer,"latest");
  assert.equal(ai.query(lookup,"烫发是星期几",today,[]).answer,"date");
  assert.equal(ai.query(lookup,"有哪些烫发日程",today,[]).answer,"");
  assert.equal(ai.query(lookup,"几次烫发相隔多久",today,[]).answer,"");
  assert.throws(()=>ai.query(lookup,"上次染发是哪一天",today,[]));
});

test("ordinary questions about a named card can be interpreted from the original sentence", () => {
  const cases = [
    ["我妈的生日是多少", "我妈的生日", "date", "active"],
    ["我妈妈生日是几号？", "我妈妈生日", "date", "active"],
    ["告诉我母亲的生日是哪天", "母亲的生日", "date", "active"],
    ["哪天是老妈的生日", "老妈的生日", "date", "active"],
    ["还有多久到妈妈生日", "妈妈生日", "remaining", "active"],
    ["我的护照什么时候到期", "护照", "date", "active"],
    ["季度预算评审是几点", "季度预算评审", "date", "active"],
    ["上次烫发离现在多久", "烫发", "latest", "active"],
    ["归档里我妈的生日日期是多少", "我妈的生日", "date", "archived"]
  ];
  for(const [source,term,answer,scope] of cases){
    const local = ai.localNamedQuery(source,today,[]);
    assert.deepEqual([local?.plan.terms[0],local?.plan.answer,local?.plan.scope],[term,answer,scope],source);
  }
  for(const source of ["那张卡是哪天","妈妈生日和我的生日分别是哪天","还有几天考四级与六级",
    "我妈的生日是5月4日","把交报告改到哪一天","未来七天有哪些日程","订阅分组里多少条日程",
    "妈妈的生日红包发多少","妈妈生日宴多少钱","如果改到妈妈生日是哪天"]){
    assert.equal(ai.localNamedQuery(source,today,[]),null,source);
  }
});

test("the query contract accepts a grounded request for a specific card detail", () => {
  const source = "给我报一下网盘续费的具体时刻";
  const query = {terms:["网盘续费"],answer:"time",answerText:"具体时刻"};
  assert.equal(ai.query({query},source,today,[],true).answer,"time");
  assert.throws(()=>ai.query({query:{...query,answerText:"几点"}},source,today,[],true),
    error=>error.code === "evidence");
  const count = "预算评审共有几条日程";
  assert.equal(ai.query({query:{terms:["预算评审"],answer:"date",answerText:"共有几条日程"}},count,today,[],true).answer,"");
});

test("card changes require a grounded action, target and replacement", () => {
  const source = "把我的优酷会员卡片删掉";
  const deletion = {action:"delete",targetText:"我的优酷会员卡片",terms:["优酷"]};
  assert.deepEqual(ai.change(deletion,source).names,["优酷会员"]);
  assert.equal(ai.change({...deletion,terms:["爱奇艺"]},source),null);
  assert.equal(ai.change(deletion,"别" + source),null);
  assert.equal(ai.change(deletion,"怎么" + source),null);
  assert.equal(ai.change(deletion,source + "，再把它归档"),null);
  assert.equal(ai.change(deletion,source.replace("卡片","这些卡片")),null);
  assert.equal(ai.change({action:"delete",terms:["会员"]},"删掉会员"),null);
  assert.equal(ai.change({action:"date",value:"下周五"},"改到下周五").reference,true);
  assert.equal(ai.change({action:"delete"},"把刚才那张删掉").reference,true);
  assert.equal(ai.change({action:"delete"},"蓝牙耳机到这了，删掉"),null);
  assert.equal(ai.change({action:"note",terms:["网盘"],value:"不要自动续费"},"把网盘备注改成不要自动续费").value,"不要自动续费");
  assert.equal(ai.change({action:"note",terms:["网盘"]},"把网盘的备注删掉").value,"");
  assert.equal(ai.change({action:"color",terms:["网盘"],value:"紫色"},"把网盘换成紫色").value,"紫色");
  assert.equal(ai.change({action:"pin",terms:["网盘"]},"把网盘取消置顶"),null);
});

test("ordinary dates, time, conflict checks and query filters keep their existing behavior", () => {
  const source = "12月20日下午3点交报告";
  const [draft] = ai.drafts({events:[{source, title:"交报告", dateText:"12月20日", timeText:"3点"}]}, source, today, []);
  assert.deepEqual([draft.date, draft.time], ["2026-12-20", "15:00"]);
  const conflict = "12月20日周五交报告";
  const [conflicted] = ai.drafts({events:[{source:conflict,title:"交报告",dateText:"12月20日"}]}, conflict, today, []);
  assert.deepEqual([conflicted.date, conflicted.warnings], ["", ["日期与星期不一致，请核对"]]);
  assert.equal(ai.date("3天前", today), "2026-12-04");
  assert.equal(ai.date("3周后", today), "2026-12-28");
  const command = "筛选30天内到期的订阅";
  const data = {intent:"filter", query:{state:"due", durationText:"30天内", terms:["订阅"]}};
  assert.equal(ai.intent(data, command), "filter");
  assert.equal(ai.query(data, command, today, []).duration, 30);
  assert.equal(ai.intent({intent:"query"}, "下周有哪些日程？"), "query");
});

test("named birthday lookup keeps the owner from the question even when the model drops it", () => {
  const own = {title:"我的生日"};
  const mom = {title:"妈妈生日", note:"我的生日应单独登记"};
  const motherInLaw = {title:"岳母生日"};
  const other = {title:"姨妈生日"};
  const all = [mom, motherInLaw, own, other];
  const broad = (event, terms) => terms.every(term => event.title.includes(term));
  assert.deepEqual(ai.namedMatches(all, "我的生日还有几天", ["生日"], broad), [own]);
  assert.deepEqual(ai.namedMatches([mom], "距我的生日还有几天", ["生日"], broad), []);
  assert.deepEqual(ai.namedMatches(all, "还有几天是我妈妈的生日", ["生日"], broad), [mom]);
  assert.deepEqual(ai.namedMatches(all, "我岳母的生日是哪天", ["生日"], broad), [motherInLaw]);
  assert.deepEqual(ai.namedMatches(all, "生日还有几天", ["生日"], broad), all);
  assert.deepEqual(ai.namedMatches(all, "我的生日和妈妈生日", ["生日"], broad), all);
  const codex = {title:"我的 Codex"};
  assert.deepEqual(ai.namedMatches([codex,{title:"Codex 续费"}],"我的 Codex 还有几天到期",["Codex"],broad),[codex]);
});

test("stream passes decoded reply deltas through before the complete response", async () => {
  const packet = text => "data: " + JSON.stringify({choices:[{delta:{content:text}}]}) + "\r\n\r\n";
  const done = 'data: {"choices":[{"finish_reason":"stop","delta":{}}]}\r\n\r\ndata: [DONE]\r\n\r\n';
  const values = [];
  const raw = new TextEncoder().encode(": keep-alive\r\n\r\n" + packet("请看") + packet("[[核对结果]]") + done);
  const net = new ReadableStream({start(controller){
    for(let i=0;i<raw.length;i+=5) controller.enqueue(raw.slice(i,i+5));
    controller.close();
  }});
  assert.equal(await ai.streamAnswer(net,text=>values.push(text)),"请看[[核对结果]]");
  assert.deepEqual(values,["请看","请看[[核对结果]]"]);
  await assert.rejects(ai.streamAnswer(new Response(packet("半句")).body,()=>{}),/中断/);
});

test("the same calendar window works across model fields, missing fields and everyday wording", () => {
  const inputs = [
    ["7天之内的日程","7天之内"],
    ["未来七天我有什么安排？","未来七天"],
    ["帮我看看往后一周有什么日程","往后一周"],
    ["接下来的一个星期有哪些事项","接下来的一个星期"],
    ["７天以内有什么日程","７天以内"]
  ];
  for(const [source, text] of inputs){
    for(const query of [
      {window:{text,basis:"calendar"}}, {rangeText:text}, {durationText:text},
      {state:"due",durationText:text,terms:[text]}, {}
    ]){
      const plan = ai.query({query},source,today,[]);
      assert.deepEqual(plan?.dates,["2026-12-07","2026-12-14"],JSON.stringify({source,query}));
      assert.equal(plan.state,"");
      assert.equal(plan.duration,null);
      assert.deepEqual(plan.terms,[]);
    }
  }
});

test("calendar dates, countdown days and elapsed days use different execution data", () => {
  const run = (source,query={})=>ai.query({query},source,today,["订阅"]);
  const due = run("30天内有哪些订阅要到期？",{rangeText:"30天内",terms:["订阅"]});
  assert.deepEqual([due?.state,due?.duration,due?.dates],["due",30,null]);
  const calendar = run("接下来两周有哪些日程到期",{durationText:"两周"});
  assert.deepEqual([calendar?.state,calendar?.duration,calendar?.dates],["due",null,["2026-12-07","2026-12-21"]]);
  const elapsed = run("有哪些正数日程累计不超过两周？");
  assert.deepEqual([elapsed?.state,elapsed?.duration,elapsed?.dates],["up",14,null]);
  assert.deepEqual(run("过去一周的日程").dates,["2026-11-30","2026-12-07"]);
  assert.deepEqual(run("12月10日至12月15日有什么安排").dates,["2026-12-10","2026-12-15"]);
  assert.deepEqual(run("这周订阅分组的日程",{rangeText:"周"}).group,"订阅");
  assert.equal(run("只看未置顶的日程").unpinned,true);
  assert.equal(run("含归档的未来7天日程",{scope:"archived"}),null);
  assert.equal(run("未来七天或下个月的日程",{rangeText:"未来七天"}),null);
  assert.equal(run("未来1.5天的日程",{rangeText:"5天"}),null);
  assert.deepEqual(run("未来17天有哪些安排",{durationText:"7天"}).dates,["2026-12-07","2026-12-24"]);
});

test("routing keeps an independent calendar question out of previous-card context", () => {
  const input = "7天之内的日程";
  const plan = ai.localQuery(input,today,[]);
  assert.equal(plan?.intent,"query");
  assert.deepEqual(plan?.plan.dates,["2026-12-07","2026-12-14"]);
  assert.equal(ai.localQuery("只看下周未置顶的日程",today,[]).intent,"filter");
  assert.equal(ai.localQuery("把下周的日程删掉",today,[]),null);
  assert.equal(ai.localQuery("未来七天的日程有几条？",today,[]).plan.presentation,"count");
  assert.equal(ai.localQuery("7天之后去银行",today,[]),null);
  assert.equal(ai.localQuery("查未来7天的读书安排",today,[]),null);
  assert.equal(ai.commandRoute({operation:{kind:"recall"}},input,plan),"query");
  assert.equal(ai.commandRoute({intent:"query",operation:{kind:"changed"}},input),"");
  assert.equal(ai.commandRoute({intent:"lookup"},"烫发"),"lookup");
});

test("a complete relative window is a query even when the user omits the word 日程", () => {
  const full = ai.localQuery("三天以内的日程",today,[]);
  for(const text of ["三天以内","3 天之内","未来三天","接下来三天？","请问三天以内的日程","看3天内的日程"]){
    const local = ai.localQuery(text,today,[]);
    assert.deepEqual(local?.plan.dates,full.plan.dates,text);
    assert.equal(local?.plan.scope,full.plan.scope,text);
    assert.equal(ai.commandRoute({intent:"clarify",reason:"window"},text,local),"query",text);
  }
  assert.deepEqual(ai.localQuery("过去三天",today,[]).plan.dates,["2026-12-04","2026-12-07"]);
  assert.equal(ai.localQuery("三天以内（含归档）",today,[]).plan.scope,"all");
  const archived = ai.localQuery("归档区里三天以内的日程",today,["个人"]);
  assert.deepEqual([archived.plan.scope,archived.plan.group,archived.plan.dates],["archived","",full.plan.dates]);
  for(const text of ["三天","明天","提前三天","三天以内交作业","三天以内的考试","三天以内或者七天以内","三天以内的理发日程"]){
    assert.equal(ai.localQuery(text,today,[]),null,text);
  }
});

test("complete duration statements survive incorrect routing across event names and amounts", () => {
  for(const [name,days] of [["视频会员",185],["储存空间订阅",302],["健身房会员",2],["保险",41]]){
    const source = "我的" + name + "还有" + days + "天到期";
    const draft = ai.localStatement(source,today,["订阅"],[]);
    const offset = (Date.parse(draft.date) - Date.parse(today))/86400000;
    assert.equal(offset,days + Number(draft.excl),source);
    assert.equal(draft.title,name + "到期");
    assert.equal(ai.commandRoute({intent:"unknown"},source,{intent:"create",draft}),"create");
    assert.deepEqual(ai.reconcileDraft(draft,[]),[draft]);
    assert.deepEqual(ai.reconcileDraft(draft,[{...draft,date:today}]),[draft]);
  }
  for(const source of ["我理发77天了","77天前我理发","我上次理发是77天前","距离上次理发已经七十七天了"]){
    const draft = ai.localStatement(source,today);
    assert.deepEqual([draft?.title,draft?.mode,draft?.date,draft?.excl],["理发","up","2026-09-21",false],source);
  }
  for(const source of ["我理发77天了吗","我是不是理发77天了","我想理发77天了","我理发7.5天了","我理发77天了，同时下周染发"]){
    assert.equal(ai.localStatement(source,today),null,source);
  }
  const source = "距上次维护设备共计过去九天";
  const [draft] = ai.drafts({events:[{source,title:"维护设备",dateText:"共计过去九天",
    offset:{durationText:"九天",direction:"before",basis:"elapsed"}}]},source,today,[]);
  assert.deepEqual([draft?.mode,draft?.date],["up","2026-11-28"]);
});

test("natural group counts keep their local scope despite a misclassified model response", () => {
  const groups = ["个人","个人工作","数据记录","个人归档","工作 [A]","工作"];
  const cases = [
    ["个人记录里有几个日程", {terms:["个人记录"]}, "个人"],
    ["个人里有几个日程", {scope:"all",scopeText:"个人"}, "个人"],
    ["请问『工作 [A]』组内一共有几条？", {}, "工作 [A]"],
    ["个人归档分组里有多少条日程", {scope:"archived",scopeText:"归档"}, "个人归档"]
  ];
  for(const [source,query,group] of cases){
    const local = ai.localQuery(source,today,groups);
    assert.equal(ai.commandRoute({operation:{kind:"follow"}},source,local),"query",source);
    for(const plan of [local.plan,ai.query({query},source,today,groups,true)]){
      assert.deepEqual([plan.group,plan.scope,plan.terms,plan.presentation],[group,"active",[],"count"],source);
    }
  }
  assert.equal(ai.localQuery(cases[0][0],today,["个人记录",...groups]).plan.group,"个人记录");
  assert.equal(ai.localQuery(cases[1][0],today,["个人记录"]).plan.group,"个人记录");
  assert.equal(ai.localQuery("个人记录里新建下周的日程",today,groups),null);
});

test("group queries keep additional constraints and flag unresolvable group names", () => {
  const groups = ["个人","工作","未来七天","Ａ","a"];
  const make = (source,query={})=>ai.query({query},source,today,groups,true);
  const combined = make("只看上周个人组里未置顶的理发日程",{terms:["个人","理发"],scope:"all",scopeText:"个人"});
  assert.deepEqual([combined.group,combined.scope,combined.terms,combined.dates,combined.unpinned],
    ["个人","active",["理发"],["2026-11-30","2026-12-06"],true]);
  assert.equal(ai.localQuery("个人里有几个日程（归档也算）",today,groups).plan.scope,"all");
  assert.equal(ai.localQuery("个人组里归档的日程有几条",today,groups).plan.scope,"archived");
  assert.equal(make("归档区里有几个日程").scope,"archived");
  assert.equal(make("未来七天内有哪些日程").group,"");
  assert.equal(make("分组「未来七天」里有哪些日程").group,"未来七天");
  assert.equal(ai.localQuery("不存在分组里有几个日程",today,groups).intent,"clarify");
  assert.throws(()=>make("不存在里有几个日程",{scope:"all",scopeText:"不存在"}),/没有找到「不存在」分组/);
  assert.throws(()=>make("个人里和工作里各有几条日程"),/你想查哪个分组/);
  assert.throws(()=>make("个人里和未知里各有几条日程"),/确认这次要查的一个分组/);
  assert.throws(()=>make("A 组里有哪些日程"),/你想查哪个分组/);
  assert.throws(()=>make("有几条理发日程",{terms:["理发"],scope:"all",scopeText:"理发"}),/确认是否要包含归档/);
});

test("a group follow-up keeps the previous count and replaces only the group", () => {
  const groups = ["个人","订阅","订阅备份","工作"];
  const previous = ai.localQuery("个人里面有几个日程",today,groups);
  for(const source of ["订阅里面呢","那订阅呢？","订阅的呢","那换成「订阅」呢","订阅分组呢"]){
    const follow = ai.followQuery(source,today,groups,previous);
    assert.equal(ai.commandRoute({intent:"clarify",reason:"evidence"},source,follow),"query",source);
    assert.deepEqual([follow.plan.group,follow.plan.presentation,follow.plan.scope,follow.plan.summary],
      ["订阅","count","active","分组 订阅"],source);
  }
  assert.equal(previous.plan.group,"个人");
  assert.equal(ai.followQuery("从未建过的组里呢",today,groups,previous).intent,"clarify");
  assert.equal(ai.followQuery("那订阅和工作里各有几条呢",today,groups,previous).intent,"clarify");
  for(const source of ["订阅里面有几个日程","三天以内","那把订阅删掉呢","那提前三天提醒我呢"]){
    assert.equal(ai.followQuery(source,today,groups,previous),null,source);
  }
  assert.equal(ai.followQuery("订阅里面呢",today,groups,null),null);
});

test("query follow-ups retain time, keywords and status, and can change an explicit condition", () => {
  const groups = ["个人","订阅"];
  const first = ai.query({query:{terms:["账单"]}},"未来七天个人分组内未置顶的账单有几条",today,groups,true);
  const follow = (text,previous)=>ai.followQuery(text,today,groups,previous);
  const second = follow("订阅里呢",{intent:"query",plan:first});
  assert.deepEqual([second.plan.group,second.plan.dates,second.plan.terms,second.plan.unpinned,second.plan.presentation],
    ["订阅",first.dates,["账单"],true,"count"]);
  const third = follow("下周呢",second);
  assert.deepEqual([third.plan.group,third.plan.dates], ["订阅",["2026-12-14","2026-12-20"]]);
  const fourth = follow("归档的呢",third);
  assert.equal(fourth.plan.scope,"archived");
  const fifth = follow("含归档呢",fourth);
  assert.equal(fifth.plan.scope,"all");
  const sixth = follow("已置顶的呢",fifth);
  assert.deepEqual([sixth.plan.scope,sixth.plan.pinned,sixth.plan.unpinned],["all",true,false]);
  const seventh = follow("有哪些日程呢",sixth);
  assert.deepEqual([seventh.plan.group,seventh.plan.presentation,seventh.plan.terms],["订阅","list",["账单"]]);
  assert.equal(follow("多少条呢",seventh).plan.presentation,"count");
  assert.equal(ai.followQuery("下周呢",today,["个人"],seventh).intent,"clarify");
});

test("archive scope reruns saved criteria and leaves the historical result IDs intact", () => {
  const snapshot = {ids:new Set(["active"]),terms:[],scope:"active"};
  const criteria = {terms:["健康度"],scope:"active",group:"数据记录",dates:["2026-11-01","2026-12-09"],presentation:"list"};
  const previous = {intent:"query",plan:snapshot,matchPlan:criteria};
  for(const input of ["归档里没有吗","去归档里面看看","那归档区呢","归档中还有吗","麻烦到归档区查一下","只查归档的"]){
    const {plan} = ai.scopeQuery(input,previous);
    assert.deepEqual(plan.terms,criteria.terms,input);
    assert.equal(plan.scope,"archived",input);
    assert.equal(plan.group,criteria.group,input);
    assert.deepEqual(plan.dates,criteria.dates,input);
    assert.equal(plan.ids,undefined,input);
  }
  for(const input of ["查看归档","我想查看归档","列出归档区的日程"]){
    const {plan} = ai.scopeQuery(input,previous);
    assert.equal(plan.scope,"archived",input);
    assert.deepEqual(plan.terms,[],input);
  }
  for(const input of ["归档","归档健康度","把这张卡片归档","归档里面这个月还有哪些日程","从归档里恢复健康度"]){
    assert.equal(ai.scopeQuery(input,previous),null,input);
  }
  const source = "归档里面的健康度有哪些";
  const command = {intent:"query",query:{scope:"archived",terms:["归档","健康度"]}};
  assert.equal(ai.commandRoute(command,source),"query");
  const query = ai.query(command,source,today,[]);
  assert.equal(query.scope,"archived");
  assert.deepEqual(query.terms,["健康度"]);
  assert.deepEqual([...snapshot.ids],["active"]);
  assert.equal(criteria.scope,"active");
});

test("spoken archive exclusions update the previous query without losing any other condition", () => {
  const plan = {scope:"all",terms:["健康度"],group:"数据记录",pinned:true,duration:null,
    dates:["2026-11-01","2026-12-20"],presentation:"count",matchedTitles:["电池健康记录"]};
  const previous = {intent:"query",matchPlan:plan,plan:{ids:new Set(["active","archived"]),terms:[]}};
  for(const input of ["不要看归档的","那就先别看已归档的呢","归档的先不看","把已归档的排除",
    "只看没归档的日程","不包含归档的","就看未归档的","只看主页上的卡片","不要看归档的，其他条件不变"]){
    const next = ai.scopeQuery(input,previous);
    assert.ok(next,input);
    const {summary,...criteria} = next.plan;
    assert.deepEqual(criteria,{...plan,scope:"active"},input);
  }
  for(const input of ["也查归档","归档的也一起算上","把归档的也算进去","含归档呢"]){
    assert.equal(ai.scopeQuery(input,previous)?.plan.scope,"all",input);
  }
  for(const input of ["不要归档健康度90","别把这张卡归档","把健康度归档","查看归档时间",
    "不要看已归档的，改查护照","归档与未归档分别有几条"]){
    assert.equal(ai.scopeQuery(input,previous),null,input);
  }
  const follow = ai.followQuery("工作分组里不要看归档的呢",today,["数据记录","工作"],previous);
  assert.deepEqual([follow?.plan.scope,follow?.plan.group,follow?.plan.terms],["active","工作",["健康度"]]);
  assert.deepEqual([...previous.plan.ids],["active","archived"]);
  assert.equal(plan.scope,"all");
});

test("archive exclusion in a new query is independent of the subject and other restrictions",()=>{
  const source = "查护照，不要看归档的";
  const selection = ai.query({query:{scope:"archived",scopeText:"归档的",terms:["护照","归档的"]}},source,today,[],true);
  assert.equal(selection.scope,"active");
  assert.deepEqual(selection.terms,["护照"]);
  const local = ai.localQuery("下周有哪些日程，不要看归档的",today,[]);
  assert.deepEqual([local?.plan.scope,local?.plan.dates],["active",["2026-12-14","2026-12-20"]]);
  assert.throws(()=>ai.query({query:{terms:["护照"]}},"查护照，排除签证和护照同时出现的记录",today,[],true),{code:"filters"});
});

test("negated title words narrow the last result and stay separate from its positive terms",()=>{
  const criteria = {terms:["理发"],scope:"all",group:"数据记录",presentation:"list",dates:["2026-09-01","2026-12-11"]};
  const ids = new Set(["both","haircut"]);
  const previous = {matchPlan:criteria,plan:{ids,terms:[],scope:"all"}};
  for(const source of ["不要包含烫发的","那就不含烫发呢","排除标题含「烫发」的","把烫发的从结果里排除","不希望看到烫发的","别留下烫发的"]){
    const result = ai.keywordFollow(source,previous);
    assert.deepEqual(result?.plan.excludeTerms,["烫发"],source);
    assert.equal(result.plan.ids,ids,source);
    assert.deepEqual(result.matchPlan.terms,["理发"],source);
    assert.deepEqual(result.matchPlan.dates,criteria.dates,source);
    assert.equal(result.matchPlan.group,"数据记录",source);
  }
  const excluded = ai.keywordFollow("也不要看染发、烫发的卡片",ai.keywordFollow("不要包含烫发的",previous));
  assert.deepEqual(excluded.matchPlan.excludeTerms,["烫发","染发"]);
  const restored = ai.keywordFollow("取消排除烫发",excluded);
  assert.deepEqual(restored.plan.excludeTerms,["染发"]);
  assert.deepEqual(restored.plan.terms,["理发"]);
  assert.equal(restored.plan.ids,undefined);
  const nextWeek=ai.keywordFollow("下周呢，排除烫发",previous,today,["数据记录"]);
  assert.deepEqual(nextWeek.plan.dates,["2026-12-14","2026-12-20"]);
  assert.deepEqual(nextWeek.plan.excludeTerms,["烫发"]);
  assert.equal(ai.keywordFollow("不要包含烫发的",null).intent,"clarify");
  assert.equal(ai.keywordFollow("查护照，不包含烫发",previous),null);
  assert.equal(ai.keywordFollow("不要包含归档的",previous),null);
  assert.equal(ai.scopeQuery("不要包含归档的",previous).plan.scope,"active");
  assert.equal(ai.keywordFollow("不要删除包含烫发的",previous),null);
  assert.equal(ai.keywordFollow("排除没有烫发的",previous).intent,"clarify");
  assert.deepEqual([...ids],["both","haircut"]);
});

test("an incorrect positive model keyword cannot reverse the user's explicit exclusion",()=>{
  const source = "查理发，不要包含烫发的";
  const plan = ai.query({query:{terms:["理发","烫发"]}},source,today,[],true);
  assert.deepEqual(plan.terms,["理发"]);
  assert.deepEqual(plan.excludeTerms,["烫发"]);
  assert.match(plan.summary,/排除标题含「烫发」/);
  const date = ai.localQuery("下周有哪些日程，不含烫发",today,[]);
  assert.deepEqual(date.plan.excludeTerms,["烫发"]);
  assert.deepEqual(date.plan.dates,["2026-12-14","2026-12-20"]);
  for(const source of ["查标题叫「不含糖咖啡」的日程","查标题叫不含糖咖啡的日程"]){
    const literal = ai.query({query:{terms:["不含糖咖啡"]}},source,today,[],true);
    assert.deepEqual(literal.terms,["不含糖咖啡"]);
    assert.deepEqual(literal.excludeTerms,[]);
  }
  const quoted = ai.keywordFollow("排除「剪发+烫发」或「牙科、补牙」", {plan:{terms:["例子"],scope:"all"}});
  assert.deepEqual(quoted.plan.excludeTerms,["剪发+烫发","牙科、补牙"]);
  assert.throws(()=>ai.query({query:{terms:["理发"],excludeTerms:["染发"]}},source,today,[],true),{code:"filters"});
  assert.throws(()=>ai.query({query:{terms:["理发","烫发"]}},"查理发，不含归档不包含烫发",today,[],true),{code:"filters"});
  const previous = {plan:{terms:["理发"],scope:"active",presentation:"list"}};
  assert.deepEqual(ai.refineQuery({query:{terms:["烫发"],excludeTerms:["烫发"]}},
    "刚才那些不要包含烫发的",today,[],previous).excludeTerms,["烫发"]);
});

test("a model refinement merges only supported filters grounded in the current message",()=>{
  const previous = {matchPlan:{scope:"all",group:"个人",terms:["健康度"],presentation:"count",
    dates:["2026-11-01","2026-12-11"],matchedTitles:["电池健康度90"]}};
  const input = "刚才那些只看数据记录分组里没置顶的，下周的";
  const fields = {group:"数据记录",pin:"unpinned",pinText:"没置顶",windowText:"下周"};
  const plan = ai.refineQuery({query:fields},input,today,["个人","数据记录"],previous);
  assert.deepEqual([plan.scope,plan.group,plan.unpinned,plan.dates,plan.terms,plan.presentation,plan.matchedTitles],
    ["all","数据记录",true,["2026-12-14","2026-12-20"],["健康度"],"count",["电池健康度90"]]);
  assert.equal(previous.matchPlan.group,"个人");
  assert.throws(()=>ai.refineQuery({query:fields},input,today,["个人","数据记录"],null),{code:"filters"});
  assert.throws(()=>ai.refineQuery({query:{...fields,windowText:"本周"}},input,today,["个人","数据记录"],previous),{code:"evidence"});
  assert.throws(()=>ai.refineQuery({query:{terms:["护照"]}},"那就查护照",today,[],previous),{code:"filters"});
  assert.throws(()=>ai.refineQuery({query:{}}, "刚才那些就照旧",today,["个人"],previous),{code:"filters"});
});

test("a request to view results distinguishes the last result from a newly named subject", () => {
  assert.deepEqual(ai.filterView("在筛选界面给我看"),{subject:""});
  assert.deepEqual(ai.filterView("把刚才的结果放到筛选页"),{subject:""});
  assert.deepEqual(ai.filterView("请在筛选页里让我看看上一轮的卡片"),{subject:""});
  assert.deepEqual(ai.filterView("我的会员订阅在筛选界面给我看"),{subject:"我的会员订阅"});
  assert.deepEqual(ai.filterView("把未置顶的会员订阅放到筛选页"),{subject:"未置顶的会员订阅"});
  assert.equal(ai.filterView("把标题改成在筛选页给我看"),null);
  assert.equal(ai.filterView("会员订阅先别在筛选页给我看"),null);
});

test("the subscription checklist and named category searches use the same scope and matching rule", () => {
  const command = "我的会员订阅在筛选界面给我看";
  const model = ai.query({query:{terms:["会员订阅"]}},command,today,[]);
  const subject = ai.filterView(command).subject;
  const local = ai.localQuery(subject,today,[],true).plan;
  for(const plan of [ai.subscriptionPlan(),model,local]){
    assert.equal(plan.scope,"active");
    assert.equal(plan.category,"subscription");
    assert.deepEqual(plan.terms,[]);
  }
  assert.equal(ai.localQuery("会员",today,[]),null);
  assert.equal(ai.localQuery("会员",today,[],true).plan.category,"subscription");
  assert.equal(ai.localQuery("含归档的会员和订阅",today,[],true).plan.scope,"all");
  assert.equal(ai.localQuery("整理一下我的会员订阅",today,[]),null);
  const named = "把优酷会员放到筛选页";
  const exact = ai.query({query:{terms:["优酷会员"]}},named,today,[]);
  assert.equal(exact.category,"");
  assert.deepEqual(exact.terms,["优酷会员"]);
  assert.equal(ai.isSubscription({title:"优酷会员"}),true);
  assert.equal(ai.isSubscription({title:"静态服务",note:"手动续费"}),true);
  assert.equal(ai.isSubscription({title:"某软件",group:"订阅"}),true);
  assert.equal(ai.isSubscription({title:"独立工作事项"}),false);
  const continued = ai.followQuery("含归档呢",today,[],{intent:"query",plan:ai.subscriptionPlan()});
  assert.equal(continued.plan.scope,"all");
  assert.equal(continued.plan.category,"subscription");
});

test("semantic filter evidence is accepted only when it was present in the user input", () => {
  const source = "眼看就作废的服务有哪些";
  const plan = ai.query({query:{state:"due",stateText:"眼看就作废",terms:["服务"]}},source,today,[]);
  assert.equal(plan.state,"due");
  assert.throws(()=>ai.query({query:{state:"due",stateText:"快到期",terms:["服务"]}},source,today,[]),
    error=>error instanceof ai.InterpretationError && error.code === "evidence");
  assert.equal(ai.localQuery("下周",today,[]),null);
});

test("calendar rules share one set of bounds across weekdays, weekends and longer periods", () => {
  const query = (text,base=today)=>ai.query({query:{}},text,base,[]);
  assert.deepEqual(query("这个周末有啥安排").dates,["2026-12-12","2026-12-13"]);
  assert.deepEqual(query("未来一个月的日程","2027-01-31").dates,["2027-01-31","2027-02-28"]);
  assert.deepEqual(query("过去一年有哪些安排","2028-02-29").dates,["2027-02-28","2028-02-29"]);
  assert.deepEqual(query("12月11日星期五的日程").dates,["2026-12-11","2026-12-11"]);
  assert.equal(query("12月11日星期一的日程"),null);
  assert.equal(query("不含归档的未来两天日程").scope,"active");
  assert.equal(ai.localStatement("我用 Apple Music 77天了",today).title,"用 Apple Music");
});

test("the API supports one explicit repair request and signals blank model output", async t => {
  const handler = require("../api/ai.js");
  const requests = [];
  t.mock.method(globalThis,"fetch",async (url, options)=>{
    const payload = JSON.parse(options.body);
    requests.push({url,payload});
    if(payload.messages.at(-1).content === "未来七天有哪些日程"){
      return Response.json({choices:[{message:{content:JSON.stringify({searchNames:["候选名称"]})}}]});
    }
    const user = JSON.parse(payload.messages.at(-1).content);
    const content = user.issue ? JSON.stringify({intent:"query",query:{windowText:"未来七天"}}) : "  ";
    return Response.json({choices:[{finish_reason:"stop",message:{content}}]});
  });
  async function call(task, issue, queryContext){
    const response = new EventEmitter();
    response.setHeader = ()=>{};
    response.status = status=>{response.statusCode = status; return response;};
    response.json = result=>{response.result = result;};
    await handler({method:"POST",headers:{"content-type":"application/json",authorization:"Bearer sk-synthetic-test"},
      body:{task,text:"未来七天有哪些日程",context:queryContext?["id","query","unknown"]:["id","unknown"],issue,queryContext}},response);
    return [response.statusCode,response.result];
  }
  const [firstStatus,first] = await call("command");
  assert.equal(firstStatus,422);
  assert.equal(first.issue,"intent");
  const [secondStatus,second] = await call("repair",first.issue);
  assert.equal(secondStatus,200);
  assert.equal(second.query.windowText,"未来七天");
  assert.equal((await call("repair","forged"))[0],400);
  assert.deepEqual(await call("names"),[200,{searchNames:["候选名称"]}]);
  assert.equal(requests[2].payload.messages.length,2);
  assert.deepEqual(requests[2].payload.messages[1],{role:"user",content:"未来七天有哪些日程"});
  assert.equal(requests.length,3);
  assert.match(requests[1].payload.messages[0].content,/上一次解释未通过/);
  assert.deepEqual(JSON.parse(requests[1].payload.messages.at(-1).content),{
    text:"未来七天有哪些日程",context:["id"],issue:ai.repairReasons.intent
  });
  await call("command",undefined,{scope:"all",named:true,grouped:true,dated:false,presentation:"count",title:"只在本机",date:"2028-02-03"});
  assert.deepEqual(JSON.parse(requests[3].payload.messages.at(-1).content),{
    text:"未来七天有哪些日程",context:["id","query"],
    queryContext:{scope:"all",named:true,grouped:true,dated:false,presentation:"count"}
  });
});

test("read-only name resolution grounds phrases and alternate names in actual cards", () => {
  const query = "还有几天考四级";
  const exam = {title:"大学英语四级考试"};
  const meeting = {title:"季度预算评审"};
  const cet = {title:"CET-4"};
  const all = [exam,meeting,cet];
  const matches = (event,terms)=>terms.every(term=>event.title.includes(term));
  assert.deepEqual(ai.namedMatches(all,query,["考四级"],matches),[]);
  const find = (text,terms,alternatives=[],events=all)=>ai.readNameCandidates(events,text,terms,alternatives);
  assert.deepEqual(find(query,["考四级"]),[exam]);
  assert.deepEqual(find(query,["考四级"],["英语考试"],[{title:"大学英语六级考试"}]),[]);
  assert.deepEqual(find(query,["考四级"],["CET4"]),[exam,cet]);
  assert.deepEqual(find("参加预算评审还有多久",["参加预算评审"]),[meeting]);
  assert.deepEqual(find("牙医复诊是哪天",["牙医复诊"],["口腔复查"],[{title:"口腔复查"}]),[{title:"口腔复查"}]);
  assert.deepEqual(find("还有几天考四级",["考四级"],[],[{title:"数学期末"}]),[]);
  assert.deepEqual(find("妈妈生日哪天",["妈妈生日"],["生日"],[{title:"爸爸生日"}]),[]);
});

test("semantic candidates preserve distinct groups, plausible aliases and duplicate records", () => {
  const question = "家里网费什么时候该交了";
  const broadband = {title:"宽带续费",group:"生活",updatedAt:1};
  const previous = {title:"宽带续费",group:"生活",updatedAt:0};
  const input = Array.from({length:60},(_,i)=>({title:"网络缴费历史"+i,group:"账单",updatedAt:100+i}));
  assert.deepEqual(ai.readNameCandidates([broadband],question,["家里网费"],[]),[]);
  const titles = ai.selectNameCandidates(input.concat(broadband,previous),question,["家里网费"],[]);
  assert.equal(titles.length,ai.candidateLimit);
  assert.deepEqual(titles.filter(entry=>entry.title === "宽带续费").map(entry=>entry.events),[[broadband,previous]]);
  assert.deepEqual(ai.selectNameCandidates([{title:"大学英语六级考试"},{title:"CET-4"}],
    "还有几天考四级",["四级"],[]).map(entry=>entry.title),["CET-4"]);
  assert.deepEqual(ai.candidateMatchNumbers([2,2,99,-1,1,"2",1.5],2),[2,1]);
  assert.equal(ai.candidateMatchNumbers("2",2),null);
});

test("candidate matching forwards only fresh numbered titles and returns verified numbers", async t => {
  const handler = require("../api/ai.js");
  const requests = [];
  t.mock.method(globalThis,"fetch",async (url, options)=>{
    requests.push(JSON.parse(options.body));
    return Response.json({choices:[{message:{content:JSON.stringify({matches:[2,2,70,1],date:"2099-01-01",action:"delete"})}}]});
  });
  async function call(titles){
    const response = new EventEmitter();
    response.setHeader = ()=>{};
    response.status = status=>{response.statusCode=status;return response;};
    response.json = data=>{response.data=data;};
    await handler({method:"POST",headers:{"content-type":"application/json",authorization:"Bearer sk-synthetic-test"},
      body:{task:"match",text:"家里网费什么时候该交",titles,history:[{text:"上轮对话"}],note:"私人备注",date:"2028-04-01"}},response);
    return [response.statusCode,response.data];
  }
  assert.deepEqual(await call(["手机账单","宽带续费"]),[200,{matches:[2,1]}]);
  assert.equal((await call([]))[0],400);
  assert.equal((await call(Array.from({length:ai.candidateLimit+1},()=> "条目")))[0],400);
  assert.equal((await call(["超长".repeat(ai.candidateTitleLimit)]))[0],400);
  assert.equal((await call([{id:"card-real",title:"宽带续费"}]))[0],400);
  assert.equal(requests.length,1);
  assert.deepEqual(requests[0].response_format,{type:"json_object"});
  assert.equal(requests[0].messages.length,2);
  assert.deepEqual(JSON.parse(requests[0].messages[1].content),{
    text:"家里网费什么时候该交",candidates:[{number:1,title:"手机账单"},{number:2,title:"宽带续费"}]
  });
});
