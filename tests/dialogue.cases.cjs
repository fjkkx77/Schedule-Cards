// Held-out natural utterances. Each group describes expected behavior, not prompt examples.
const D=require("../dialogue.js");
const history=[
  {number:1,text:"整理一下我的会员订阅",count:6,category:"subscription",scope:"active"},
  {number:2,text:"苹果的先不管",count:4,tool:"refine",refs:[1],scope:"active"},
  {number:3,text:"收进归档的也有吗，只看那里的",count:3,tool:"refine",refs:[2],scope:"archived"},
  {number:4,text:"把刚才的四个和这三个放一起",tool:"union",refs:[2,3],count:7,scope:"all"},
  {number:5,text:"学校那场英语考试几号",count:1,scope:"active",tool:"search"}
];
const cases=[];
function group(name,n,questions,accept){
  for(const text of questions.split("|")){
    const topics=history.slice(0,n);
    cases.push({name,text,topics,accept:data=>{
      const q=data?.read;
      if(q){
        const frames=topics.map(t=>({number:t.number,source:t.text,plan:{terms:[],scope:t.scope,category:t.category,duration:null},ids:Array.from({length:t.count},(_,i)=>i)}));
        try{D.prepare(q,text,"2026-12-13",["工作","个人"],frames);}catch{return false;}
      }
      return !!accept(q||{},data);
    }});
  }
}
const search=q=>q.tool==="search"&&q.terms?.length;
const from=(q,n)=>q.refs?.length===1&&q.refs[0]===n;
const joined=q=>q.tool==="union"&&q.refs?.length===2&&q.refs.includes(2)&&q.refs.includes(3);
group("剩余时间",1,"还有几天考四级|距离我的驾考还剩多久|离房租续签还有多少天|能帮我算算离答辩还差几天吗|下次交网费倒计时多少天|离我妈生日还有几天呀|距离护照到期还差多少天|还有几天要还车贷来着|离体检没几天了吧，还剩几天|宽带续费还要等几天",q=>search(q)&&q.answer==="remaining");
group("口语找卡",0,"哪天去复查牙齿|家里上网那笔钱几号交|英语四级定在哪天|小王的婚礼是几号呀|我给猫打针约在哪天|驾照换证是哪天|咱们团建定的哪天|下一回理发约的几号|我的年检是啥时候|租房合同哪天到期",q=>search(q)&&q.answer==="date");
group("换范围",2,"去归档里瞅瞅|那收起来的那些呢|只查归档里的|把搜索范围改成已归档|归档里是不是漏了几条|我说的是已经归档的|只要收进归档的那些|换到归档区按同样条件查|旧的归档记录里有没有|这次翻翻归档区就行",q=>q.tool==="refine"&&from(q,2)&&q.scope==="archived");
group("排除",1,"苹果的先不管|别把腾讯那几条算进去|把网盘相关的去掉|里面不带视频这两个字的|不要包含音乐|去掉名称里有试用的|优酷的不用给我看|排除海外的那部分|除了苹果之外的留下|爱奇艺就算了，其他照旧",q=>q.tool==="refine"&&from(q,1)&&q.excludeTerms?.length&&!q.terms?.length);
group("合并",3,"这三张跟前面四张一块看|把三张和刚才的四张合并|刚才那四个和这几个都列给我|合并后两次的结果|把第二批第三批放在一张清单里|归档的三项和前面四项合起来|把刚刚两批去重汇总|把第二次和第三次结果并起来|这三个加上刚才的四个|合在一起看，我说的是三项和四项那两批",joined);
group("切回旧话题",5,"切回刚才七个订阅|回到刚才合起来那一批|还是聊刚整理到一起的七张卡|刚才那七个会员我想再看看|回到英语考试之前那份合并清单|恢复七个订阅那一屏|把刚刚汇总的七张再列出来|刚才查的会员合并结果调出来|再看看四加三那一批|回到上一个话题的合并结果",q=>from(q,4)&&q.tool==="resume");
group("打开筛选",4,"在筛选界面给我看|把它们拿到筛选页去|用筛选页看这几条|切换到筛选视图|筛选界面打开这组|放在筛选页面展示吧|刚才这些去筛选页瞧瞧|帮我打开筛选界面显示刚才那些|把这七张放到筛选页里|去筛选里给我展开",q=>from(q,4)&&q.view==="filter");
group("指定卡片",4,"第二张在周几|排第二的那个星期几|第二项是星期几来着|第2个在礼拜几|看看第二个的星期|列表第二条周几呀|第二张安排在哪个星期几|帮我看一下排在第二位的那天是周几|这七个里的第二个礼拜几|请告诉我第2张在周几",q=>q.position===2&&from(q,4)&&q.answer==="weekday");
group("日期范围",0,"下周有哪些安排|明天我忙啥|今天安排了几件事|这周哪天事情最多|过去七天有哪些日程|下个月都有什么事|本周有什么安排|后天有几个安排|未来三天都安排了什么|明天都得干嘛",q=>q.tool==="search"&&q.windowText&&!q.terms?.length);
group("写入界限",0,"给我新建明天交报告|帮我记下后天还书|下周一去体检，帮我建一条|明天早上八点开组会|添加日程，明天去修车",(_,d)=>d.intent==="create"&&d.events?.length);
group("查询与写入区分",0,"把牙医复诊那张归档|删掉电影票那条日程|把房租提醒置顶|把英语考试改到明天|把理发那张移到个人组",(_,d)=>d.operation?.kind==="change");
if(cases.length!==100)throw Error("Expected 100 checks");
module.exports=cases;
