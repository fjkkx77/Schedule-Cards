const test=require("node:test"), assert=require("node:assert/strict");
const A=require("../schedule-ai.js"), D=require("../dialogue.js");
const frames=[["a","b","c"],["b"],["c","d"]].map((ids,i)=>({number:i+1,ids,plan:{terms:[],scope:"active",duration:null}}));
const plan=(input,options)=>D.prepare({tool:"search",presentation:"list",...options},input,"2026-12-18",["学习"],frames).plan;
test("read constraints use complete original expressions",()=>{
  assert.equal(plan("13天内到期的日程",{windowText:"3天内",state:"due"}).duration,13);
  assert.equal(plan("少于13天到期",{windowText:"13天",state:"due"}).duration,12);
  const p=plan("学习组里未置顶的日程有几条",{presentation:"count"});
  assert.ok(p.unpinned);assert.equal(p.group,"学习");
  assert.equal(plan("只看归档的会员",{scope:"all",category:"subscription"}).scope,"archived");
  assert.equal(plan("不包含归档的会员",{scope:"all"}).scope,"active");
  assert.throws(()=>plan("未来13天",{windowText:"过去13天"}));
});
test("multiple references cannot silently collapse, labels are not exclusions",()=>{
  const union=plan("把第二批第三批放在一张清单里",{tool:"refine",refs:[3]});
  assert.deepEqual([...union.ids],["b","c","d"]);
  assert.deepEqual(union.parents,[2,3]);
  const sub=plan("从第一组去掉第二组",{tool:"difference",refs:[1,2]});
  assert.deepEqual([...sub.ids],["a","c"]);assert.deepEqual(sub.excludeTerms,[]);
  assert.deepEqual(plan("排除标题含「第二组」",{tool:"refine",refs:[1],excludeTerms:["第二组"]}).excludeTerms,["第二组"]);
  assert.throws(()=>plan("合并第1组和第9组",{tool:"refine",refs:[1]}));
});
test("mutation targets keep distinguishing words and numbers",()=>{
  for(const [name,term] of [["电影票","电影票"],["小王2号电影票","电影票"],["电影票第二版","电影票"]]){
    const targetText=name+"那条日程";
    assert.deepEqual(A.change({action:"delete",targetText,terms:[term]},"删掉"+targetText).names,[name]);
  }
});
test("draft parsing keeps items beyond the first page and dates needing review",()=>{
  for(const n of [15,16,17]){
    const events=Array.from({length:n},(_,i)=>({title:"读书第"+(i+1)+"章",dateText:i?"明天":""})).map(e=>({...e,source:e.dateText+e.title}));
    const result=A.drafts({events},events.map(e=>e.source).join("\n"),"2026-12-18",[]);
    assert.equal(result.length,n);assert.equal(result[0].date,"");assert.ok(result[0].warnings.length);
  }
});
