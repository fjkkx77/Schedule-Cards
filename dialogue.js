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
  function prepare(q,source,base,groups,frames){
    check(q && tools.includes(q.tool) && Object.keys(q).every(k=>fields.includes(k)));
    const quoted=s=>typeof s==="string"&&s.trim()&&s.length<=160&&A.norm(source).includes(A.norm(s));
    const refs=values(q.refs??[],6,Number.isSafeInteger);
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
    const terms=values(q.terms??[],8,quoted).map(A.norm);
    const excluded=values(q.excludeTerms??[],8,quoted).map(A.norm);
    // A model cannot silently turn an explicit negative condition into a positive one.
    const negative=excluded.length||clear.includes("excludeTerms")?[]:A.explicitExclusions(source);
    for(const word of negative)if(!excluded.includes(word))excluded.push(word);
    if(terms.length){
      plan.terms=[...new Set([...(plan.terms||[]),...terms.filter(t=>!excluded.includes(t))])];
      plan.birthday=A.birthdayReference(source)||plan.birthday;
    }
    plan.excludeTerms=[...new Set([...(plan.excludeTerms||[]),...excluded])];
    check(!plan.terms.some(t=>plan.excludeTerms.includes(t)));
    if(q.literal!=null){check(typeof q.literal==="boolean");plan.literal=q.literal;}
    if(q.aliases!=null)plan.aliases=values(q.aliases,8,s=>typeof s==="string"&&s.trim()&&s.length<=80);
    if(q.windowText!=null||plan.windowText&&(q.state||clear.includes("state"))){
      const word=q.windowText||plan.windowText;
      if(q.windowText!=null)check(quoted(word),"window");
      const w=A.queryWindow(word,base,[],plan.state);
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
