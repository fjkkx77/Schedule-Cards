/* Model-selected read tools. No DOM, fetch, storage, or mutation permissions here. */
(function(root, factory){
  if(typeof module === "object" && module.exports) module.exports = factory(require("./schedule-ai.js"));
  else root.ScheduleDialogue = factory(root.ScheduleAI);
})(globalThis, function(A){
  "use strict";
  const tools = ["search","refine","resume","union","intersect","difference","select"];
  const scopes = ["active","archived","all"];
  const sorts = ["asc","desc","original"];
  const detail = ["date","weekday","time","remaining","latest","group"];
  const modes = ["list","count","busy","agenda"];
  const fields = ["tool","refs","position","sort","scope","terms","excludeTerms","group","category","state","pin",
    "windowText","presentation","answer","view","clear","aliases","literal"];
  function check(ok,reason="filters"){
    if(!ok) throw new A.InterpretationError(reason);
  }
  function values(xs,max,valid){
    check(Array.isArray(xs) && xs.length<=max && xs.every(valid));
    return [...new Set(xs)];
  }
  function snapshot(number,source,context,cards){
    const plan=context.matchPlan || context.plan;
    return {number,source,plan,ids:cards.map(ev=>ev.id),summary:context.plan.summary};
  }
  // Only user wording and coarse, verified metadata can leave the browser.
  function describe(frames){
    return frames.slice(-16).map(({number,source,plan,ids})=>({
      number,text:source.slice(0,200),count:ids.length,scope:plan.scope||"active",
      ...(plan.category?{category:plan.category}:{}),...(plan.state?{state:plan.state}:{}),
      ...(plan.pinned||plan.unpinned?{pin:plan.pinned?"pinned":"unpinned"}:{}),
      ...(plan.sort?{sort:plan.sort}:{}),...(plan.parents?.length?{refs:plan.parents}:{}),
      ...(plan.tool?{tool:plan.tool}:{})
    }));
  }
  function cleanTopics(topics){
    if(!Array.isArray(topics))return [];
    return topics.slice(-16).filter(t=>Number.isSafeInteger(t?.number)&&t.number>0&&typeof t.text==="string"&&
      Number.isSafeInteger(t.count)&&t.count>=0).map(t=>{
      const clean={number:t.number,text:t.text.slice(0,200),count:t.count};
      for(const [key,allowed] of Object.entries({scope:scopes,category:["subscription"],state:["due","up","overdue"],
        pin:["pinned","unpinned"],sort:sorts,tool:tools})){
        if(allowed.includes(t[key])) clean[key]=t[key];
      }
      if(Array.isArray(t.refs))clean.refs=t.refs.filter(n=>Number.isSafeInteger(n)&&n>0&&n<t.number).slice(0,6);
      return clean;
    });
  }
  function combine(tool,frames){
    const [first,...rest]=frames;
    if(tool==="union")return [...new Set(frames.flatMap(t=>t.ids))];
    const sets=rest.map(f=>new Set(f.ids));
    return first.ids.filter(id=>tool==="intersect"?sets.every(set=>set.has(id)):sets.every(set=>!set.has(id)));
  }
  function prepare(q,source,base,groups,frames,hints){
    check(q && tools.includes(q.tool) && Object.keys(q).every(k=>fields.includes(k)));
    const quoted=s=>typeof s==="string"&&s.trim()&&s.length<=160&&A.norm(source).includes(A.norm(s));
    // Reserve the actual reference spans before extracting title exclusions.
    const unquoted=A.norm(source).replace(/「[^」]*」|“[^”]*”|"[^"]*"|『[^』]*』/g," ");
    const ordinal=/第([零〇一二两三四五六七八九十0-9]+)(?:组|批)/g;
    const mentioned=[...new Set(Array.from(unquoted.matchAll(ordinal),m=>A.integer(m[1])))];
    let refs=values(q.refs??[],6,Number.isSafeInteger);
    if(mentioned.length>=2){
      check(mentioned.length<=6&&mentioned.every(Number.isSafeInteger),"details");
      const union=/合并|并集|放(?:在|到)?(?:一[张份个]?(?:清单|列表)|一起)|汇总|加在一起/.test(unquoted);
      if(union&&!/去掉|减去|差集|交集|共同|不要|排除/.test(unquoted)){
        refs=mentioned;
        q={...q,tool:"union"};
      }else{
        check(refs.length===mentioned.length&&mentioned.every(n=>refs.includes(n)),"details");
        if(q.tool==="difference")check(refs[0]===mentioned[0],"details");
      }
    }
    const joined=["union","intersect","difference"].includes(q.tool);
    const start=q.tool==="search";
    check(start?refs.length===0:joined?refs.length>=2:refs.length===1,"details");
    const chosen=refs.map(n=>frames.find(f=>f.number===n));
    check(chosen.every(Boolean),"details");
    const prior=chosen[0];
    const plan=start||joined?{scope:joined?"all":"active",terms:[],excludeTerms:[],duration:null,presentation:"list"}:
      {...prior.plan,answer:"",presentation:"list"};
    plan.tool=q.tool;
    plan.parents=refs;
    plan.input=source;
    if(joined){
      plan.ids=new Set(combine(q.tool,chosen));
      plan.resultLabel={union:"合并结果",intersect:"共有日程",difference:"去除重复项后"}[q.tool];
    }
    if(q.tool==="union")plan.sourceCount=chosen.reduce((n,f)=>n+f.ids.length,0);
    if(q.tool==="resume"||q.tool==="select"){
      plan.ids=new Set(prior.ids);
    }
    if(q.tool==="select"){
      const n=q.position;
      check(Number.isInteger(n)&&n!==0&&Math.abs(n)<=prior.ids.length,"details");
      plan.ids=new Set([prior.ids.at(n>0?n-1:n)]);
      plan.resultLabel="第 "+(n>0?n:prior.ids.length+n+1)+" 张";
    }else check(q.position==null);
    const clear=values(q.clear??[],8,x=>["terms","excludeTerms","group","category","pin","state","windowText","scope"].includes(x));
    for(const k of ["scope","state","category","group","pin","windowText","terms","excludeTerms"]){
      if(clear.includes(k))check(q[k]==null);
      if(q.tool==="resume"||q.tool==="select")check(q[k]==null&&!clear.length);
    }
    if(q.tool==="refine"){
      const widen=clear.length || ["scope","state","group","category","windowText","pin"].some(k=>q[k]!=null);
      if(widen && !plan.fixedSet)delete plan.ids;
      else if(!widen)plan.ids=new Set(prior.ids);
      if(plan.fixedSet&&widen)plan.ids=new Set(plan.fixedSet);
    }
    if(joined)plan.fixedSet=[...plan.ids];
    if(clear.includes("terms"))Object.assign(plan,{terms:[],aliases:[],birthday:null,literal:false});
    if(clear.includes("excludeTerms"))plan.excludeTerms=[];
    if(clear.includes("scope"))plan.scope="active";
    for(const k of ["group","category","state"])if(clear.includes(k))delete plan[k];
    if(clear.includes("pin"))plan.pinned=plan.unpinned=false;
    if(clear.includes("windowText"))Object.assign(plan,{dates:null,duration:null,windowText:""});
    for(const [key,allowed] of Object.entries({scope:scopes,category:["subscription"],state:["due","up","overdue"],
      pin:["pinned","unpinned"],sort:sorts,answer:detail,presentation:modes,view:["chat","filter"]})){
      if(q[key]==null)continue;
      check(allowed.includes(q[key]));
      if(key==="pin")Object.assign(plan,{pinned:q.pin==="pinned",unpinned:q.pin==="unpinned"});
      else if(key!=="view")plan[key]=q[key];
    }
    if(q.group!=null){
      check(quoted(q.group));
      const choices=groups.filter(g=>A.norm(g)===A.norm(q.group));
      check(choices.length===1);
      plan.group=choices[0];
    }
    if(plan.group)check(groups.includes(plan.group));
    const style=A.presentationRequest(source,hints);
    const inData=word=>q.literal||A.norm(style.data).includes(word);
    const terms=values(q.terms??[],8,quoted).map(A.norm).filter(inData);
    const referenceText=joined?unquoted.replace(ordinal," ").replace(/(?:上|前|这|那)一?[批组]/g," "):unquoted;
    const group=A.queryGroup(referenceText,groups);
    if(!joined&&group.message&&/分组|组里|组内/.test(referenceText))check(false,"filters");
    if(group.group&&(referenceText.includes(A.norm(group.group)+"组")||referenceText.includes("分组"))){
      plan.group=group.group;
    }
    const explicit=A.selection(referenceText);
    if(explicit.unpinned||explicit.pinned&&!/取消置顶|不限置顶/.test(referenceText)){
      plan.unpinned=explicit.unpinned;
      plan.pinned=explicit.pinned;
    }
    if(!joined&&q.tool!=="resume"&&q.tool!=="select"&&/归档/.test(referenceText)){
      if(/(?:只|仅)(?:要|看|查|搜|保留|显示)?(?:已)?归档|只看那里/.test(referenceText))plan.scope="archived";
      else if(explicit.scope!=="active"||/未归档|不.{0,4}归档|排除归档|去掉归档/.test(referenceText))plan.scope=explicit.scope;
    }
    const reserved=word=>joined&&!/[「“"『]/.test(source)&&/^(?:第[零〇一二两三四五六七八九十0-9]+|[上前这那]一?)[批组]$/.test(word)&&!referenceText.includes(word);
    const predicate=word=>!reserved(word)&&inData(word);
    const excluded=values(q.excludeTerms??[],8,quoted).map(A.norm).filter(predicate);
    // A model cannot silently turn an explicit negative condition into a positive one.
    const negative=excluded.length||clear.includes("excludeTerms")?[]:A.explicitExclusions(style.omit.size?style.data:source).filter(predicate);
    for(const word of negative)if(!excluded.includes(word))excluded.push(word);
    if(terms.length){
      plan.terms=[...new Set([...(plan.terms||[]),...terms.filter(t=>!excluded.includes(t))])];
      plan.birthday=A.birthdayReference(source)||plan.birthday;
    }
    plan.excludeTerms=[...new Set([...(plan.excludeTerms||[]),...excluded])];
    check(!plan.terms.some(t=>plan.excludeTerms.includes(t)));
    if(q.literal!=null){check(typeof q.literal==="boolean");plan.literal=q.literal;}
    if(q.aliases!=null)plan.aliases=values(q.aliases,8,s=>typeof s==="string"&&s.trim()&&s.length<=80);
    const times=A.timeExpressions(referenceText);
    const infer=times.length&&["search","refine"].includes(q.tool)&&!q.literal&&!q.answer&&!clear.includes("windowText");
    if(q.windowText&&!times.length){
      const quotedWindow=A.norm(q.windowText);
      const digits=/[零〇一二两三四五六七八九十0-9]/;
      const at=unquoted.indexOf(quotedWindow);
      check(at>=0&&!(digits.test(quotedWindow[0])&&digits.test(unquoted[at-1]||"")),"window");
    }
    if(q.windowText!=null||infer||plan.windowText&&(q.state||clear.includes("state"))){
      if(q.windowText!=null)check(quoted(q.windowText),"window");
      const word=q.windowText||(!infer&&plan.windowText)||"";
      const windowSource=q.windowText||infer?referenceText:word;
      if(!plan.state&&explicit.state&&times.length&&!q.answer)plan.state=explicit.state;
      const w=A.queryWindow(windowSource,base,word?[A.norm(word)]:[],plan.state);
      check(w.dates||w.duration!=null,"window");
      Object.assign(plan,{dates:w.dates,duration:w.duration,windowText:w.text});
    }
    if(plan.presentation==="busy"||plan.presentation==="agenda")check(plan.dates,"window");
    if(plan.answer)check(q.view!=="filter"&&plan.presentation==="list");
    if(start&&terms.length&&!plan.answer&&!q.presentation&&!q.view)check(false,"details");
    if(start&&plan.answer)check(plan.terms.length||plan.category||plan.group,"details");
    plan.summary=A.querySummary(plan)+(plan.sort==="desc"?" · 日期从晚到早":plan.sort==="asc"?" · 日期从早到晚":"");
    return {plan,filter:q.view==="filter",prior};
  }
  return {prepare,snapshot,describe,cleanTopics};
});
