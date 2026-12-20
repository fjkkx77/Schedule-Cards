/* DeepSeek 找出原文中的词，日期、时刻和查询边界由这里计算。 */
(function(root, factory){
  if(typeof module === "object" && module.exports) module.exports = factory();
  else root.ScheduleAI = factory();
})(typeof globalThis === "object" ? globalThis : this, function(){
  "use strict";

  const WEEK = "日一二三四五六";
  const DIGITS = "零一二三四五六七八九";
  const clean = (value, max = 160) => typeof value === "string" ? value.trim().slice(0, max) : "";
  const norm = value => value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  const quoted = (source, value) => !!value && norm(source).includes(norm(value));
  const integer = value => {
    const s = value.replace(/两/g, "二").replace(/[〇○]/g, "零");
    if(/^\d+$/.test(s)) return +s;
    if(/^[零一二三四五六七八九]+$/.test(s)) return +[...s].map(ch => DIGITS.indexOf(ch)).join("");
    const m = /^([一二三四五六七八九])?十([一二三四五六七八九])?$/.exec(s);
    return m ? (m[1] ? DIGITS.indexOf(m[1]) : 1) * 10 + (m[2] ? DIGITS.indexOf(m[2]) : 0) : NaN;
  };
  const part = "[0-9〇零一二三四五六七八九十两]+";
  const relativeUnit = "天|日|个?星期|周";
  const remaining = "(?:还剩(?:下)?|还有|还要|还需|尚有|只剩|剩余|剩下)";
  const deadline = "(?:到期|过期|截止|结束|失效)";
  const soon = "(?:就(?:要|会)?|才(?:会)?|即将|将)?";
  const remainingDeadline = "(" + remaining + ")(" + part + ")(" + relativeUnit + ")" + soon + "(" + deadline + ")";
  const subscriptionGroups = ["订阅", "会员", "续费"];
  const palette = {blue:/蓝|blue/i, orange:/橙|orange/i, red:/红|red/i,
    green:/绿|green/i, purple:/紫|purple/i, gray:/灰|gr[ae]y/i};
  const iso = d => d.toISOString().slice(0, 10);
  function strictDate(year, month, day){
    if(!Number.isInteger(year) || year < 1900 || year > 2199 || !Number.isInteger(month) ||
       month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > 31) return "";
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCMonth() === month - 1 ? iso(date) : "";
  }
  function shift(date, days){
    const d = new Date(date + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + days);
    return iso(d);
  }
  function relativeDate(base, count, unit, sign = 1){
    const n = integer(count);
    if(!Number.isInteger(n) || n > 3650) return "";
    return shift(base, n * (/天|日/.test(unit) ? 1 : 7) * sign);
  }
  function monthRange(base, offset){
    const d = new Date(base + "T00:00:00Z");
    const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1));
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    return [iso(start), iso(end)];
  }
  function monday(base){
    const day = new Date(base + "T00:00:00Z").getUTCDay();
    return shift(base, -(day + 6) % 7);
  }
  function date(text, base, direction){
    const normalized = norm(text);
    const left = new RegExp("^" + remainingDeadline + "$").exec(normalized);
    if(left) return relativeDate(base, left[2], left[3]);
    const s = normalized.replace(/^(?:截至|截止到|截止|从|到|于)/, "")
      .replace(/(?:之前|以前|为止|前截止|截止)$/, "");
    let m;
    const offsets = {今天:0, 今日:0, 今早:0, 今晚:0, 昨天:-1, 昨日:-1, 昨晚:-1, 前天:-2, 明天:1, 明日:1, 明早:1, 明晚:1, 后天:2, 大后天:3};
    if(Object.hasOwn(offsets, s)) return shift(base, offsets[s]);
    m = new RegExp("^(" + part + ")(" + relativeUnit + ")(之?[前后])$").exec(s);
    if(m) return relativeDate(base, m[1], m[2], m[3].endsWith("前") ? -1 : 1);
    m = /^(上上|下下|本|这|上|下)?(?:周|星期|礼拜)([一二三四五六日天])$/.exec(s);
    if(m){
      const week = {"上上":-2, "上":-1, "本":0, "这":0, "下":1, "下下":2};
      const day = (WEEK.indexOf(m[2] === "天" ? "日" : m[2]) + 6) % 7;
      const value = shift(monday(base), (week[m[1]] || 0) * 7 + day);
      if(m[1]) return value;
      if(direction === "up" && value > base) return shift(value, -7);
      return direction !== "up" && value < base ? shift(value, 7) : value;
    }
    m = /^(下个?月|本月|这个月|上个?月)?月?(?:底|末|最后一天)(?:前)?$/.exec(s);
    if(m && s !== "底" && s !== "末") return monthRange(base, m[1]?.startsWith("下") ? 1 : m[1]?.startsWith("上") ? -1 : 0)[1];
    m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
    if(m) return strictDate(+m[1], +m[2], +m[3]);
    const y = +base.slice(0, 4);
    const noYear = (month, day) => {
      const value = strictDate(y, month, day);
      if(!value) return "";
      if(direction === "down" && value < base) return strictDate(y + 1, month, day);
      if(direction === "up" && value > base) return strictDate(y - 1, month, day);
      return value;
    };
    m = new RegExp("^(?:(" + part + "|明|今|去)年)?(" + part + ")月(" + part + ")(?:日|号)?(?:前)?$").exec(s);
    if(m){
      const year = m[1] ? m[1] === "明" ? y + 1 : m[1] === "去" ? y - 1 : m[1] === "今" ? y : integer(m[1]) : y;
      return m[1] ? strictDate(year, integer(m[2]), integer(m[3])) : noYear(integer(m[2]), integer(m[3]));
    }
    m = /^(\d{1,2})[-/.](\d{1,2})$/.exec(s);
    return m ? noYear(+m[1], +m[2]) : "";
  }
  function time(text){
    const s = norm(text);
    const match = new RegExp("^(凌晨|早晨|早上|上午|中午|下午|傍晚|晚上|晚间|夜间|夜里|今晚|明晚|昨晚|今早|明早|晚)?(" + part +
      ")(?::(" + part + ")|[点时](?:(" + part + ")分?|(半|一刻|三刻))?)$").exec(s);
    if(!match) return "";
    let hour = integer(match[2]);
    if(match[1] && (hour < 1 || hour > 12 && /早|凌晨|上午/.test(match[1]))) return "";
    const minute = match[3] || match[4] ? integer(match[3] || match[4]) : ({半:30, 一刻:15, 三刻:45}[match[5]] || 0);
    if(/[下午傍晚夜]/.test(match[1] || "") && !/上午/.test(match[1] || "") && hour < 12) hour += 12;
    if(/早|凌晨|上午/.test(match[1] || "") && hour === 12) hour = 0;
    if(!Number.isInteger(hour) || hour > 23 || minute > 59 || !Number.isInteger(minute)) return "";
    return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
  }
  const windowPrefix = "接下来(?:的)?|接着的|未来|今后|往后|此后|过去|最近|近|往前|前";
  const metricUnit = "天|日|周|个?(?:星期|礼拜)";
  const windowUnit = metricUnit + "|个?月|年";
  const relativeWindow = new RegExp("^(" + windowPrefix + ")?(" + part + ")(" + windowUnit + ")(之?内|以内)?$");
  const limitWindow = new RegExp("^(?:不超过|不满|至多|最多|小于|少于)?(" + part + ")(" + metricUnit + ")(之?内|以内|以下)?$");
  const windowLimitToken = "(?:(?:不超过|不满|至多|最多|小于|少于)" + part + "(?:" + windowUnit + ")|" +
    part + "(?:" + windowUnit + ")(?:之?内|以内|以下))";
  const weekdayToken = "(?:上上|下下|上|下|本|这)?(?:周|星期|礼拜)[一二三四五六日天]";
  const weekend = "(?:上上|下下|本|这(?:个)?|上(?:个)?|下(?:个)?)?周末";
  const namedPeriod = "(?:" + weekend + "|(?:上上|下下|上|下|本|这)(?:周|星期|礼拜)|(?:上个?|下个?|本|这个?)月)";
  const monthDay = "(?:(?:" + part + "|明|今|去)年)?" + part + "月" + part + "(?:日|号)?";
  const singleDay = "(?:[0-9]{4}[-/.][0-9]{1,2}[-/.][0-9]{1,2}|" + monthDay + "|" + weekdayToken +
    "|大后天|今天|今日|今早|今晚|昨天|昨日|昨晚|前天|明天|明日|明早|明晚|后天|(?:(?:上个?|下个?|本|这个?)月|月)(?:底|末|最后一天))";
  const priorNumeric = "(?<![0-9〇零一二三四五六七八九十两.负−-])";
  function timeExpressions(input){
    const text = norm(input).replace(/[「『“]([^」』”]+)[」』”]/g,(whole,inner)=>
      range(inner,"2000-06-15") ? inner : " ".repeat(whole.length));
    const re = new RegExp(priorNumeric + "(?:" + singleDay + "(?:至|到|[~—])(?:" + singleDay +
      "|" + part + "(?:日|号))|(?:" + windowPrefix + ")" + part + "(?:" + windowUnit + ")(?:之?内|以内)?|" +
      windowLimitToken + "|" + singleDay + "|" + namedPeriod + ")", "g");
    return [...new Set(text.match(re) || [])];
  }
  function windowDays(text){
    const m = limitWindow.exec(text);
    if(!m) return null;
    const count = integer(m[1]) * (/天|日/.test(m[2]) ? 1 : 7);
    if(!Number.isInteger(count) || count > 3650) return null;
    return /^(?:不满|小于|少于)/.test(text) ? count - 1 : count;
  }
  function range(text, base){
    const s = norm(text);
    let m = new RegExp("^(" + weekend + ")$").exec(s);
    if(m){
      const offsets = {"上上":-2,"下下":2,"上":-1,"下":1};
      const lead = m[1].replace(/(?:个)?周末$/,"");
      const saturday = shift(monday(base),(offsets[lead] || 0) * 7 + 5);
      return [saturday,shift(saturday,1)];
    }
    m = /^(上上|下下|本|这|上|下)(?:周|星期|礼拜)$/.exec(s);
    if(m){
      const offsets = {"上上":-2, "上":-1, "本":0, "这":0, "下":1, "下下":2};
      const start = shift(monday(base), offsets[m[1]] * 7);
      return [start, shift(start, 6)];
    }
    m = /^(上个?|下个?|本|这(?:个)?)月$/.exec(s);
    if(m) return monthRange(base, m[1].startsWith("下") ? 1 : m[1].startsWith("上") ? -1 : 0);
    m = relativeWindow.exec(s);
    if(m && (m[1] || m[4])){
      const count = integer(m[2]), unit = m[3], past = /^(?:过去|最近|近|往前|前)$/.test(m[1] || "");
      if(!Number.isInteger(count)) return null;
      const direction = past ? -1 : 1;
      let other;
      if(/月|年/.test(unit)){
        const months = count * (unit === "年" ? 12 : 1);
        if(months > 120) return null;
        const [start,end] = monthRange(base,months*direction);
        other = start.slice(0,8) + String(Math.min(+base.slice(8),+end.slice(8))).padStart(2,"0");
      }else{
        const days = count * (/天|日/.test(unit) ? 1 : 7);
        if(days > 3650) return null;
        other = shift(base,days*direction);
      }
      return past ? [other,base] : [base,other];
    }
    m = /^(.+?)(?:至|到|[~～—])(.+)$/.exec(s);
    if(m){
      const start = date(m[1], base);
      let end = date(m[2], base);
      if(start && /^(?:周|星期|礼拜)[一二三四五六日天]$/.test(m[2])) end = date(m[2], start);
      const day = new RegExp("^(" + part + ")(?:日|号)$").exec(m[2]);
      if(!end && start && day) end = strictDate(+start.slice(0, 4), +start.slice(5, 7), integer(day[1]));
      return start && end && start <= end ? [start, end] : null;
    }
    const one = date(s, base);
    return one ? [one, one] : null;
  }
  function dateEvidence(source, raw){
    if(!quoted(source, raw)) return "";
    const evidence = norm(raw);
    const line = norm(source);
    const before = line.slice(0, line.indexOf(evidence));
    if(/^(?:周|星期|礼拜)/.test(evidence)){
      return (/(上上|下下|上|下|本|这)$/.exec(before)?.[0] || "") + evidence;
    }
    if(new RegExp("^" + part + "月").test(evidence)){
      return (new RegExp("(?:" + part + "|明|今|去)年$").exec(before)?.[0] || "") + evidence;
    }
    return evidence;
  }
  function draftDateEvidence(source, raw){
    const evidence = dateEvidence(source, raw);
    if(!evidence) return "";
    const line = norm(source);
    const at = line.indexOf(evidence);
    // A quoted suffix like "0天后" in "30天后" is not a complete date.
    const startsWithDuration = new RegExp("^" + part + "(?:" + relativeUnit + ")").test(evidence);
    if(startsWithDuration && /[0-9〇零一二三四五六七八九十两点.负−-]$/.test(line.slice(0, at))) return "";
    if(!startsWithDuration && !new RegExp("^" + remaining).test(evidence)) return evidence;
    if(line.indexOf(evidence, at + 1) !== -1) return evidence;
    for(const match of line.matchAll(new RegExp(remainingDeadline, "g"))){
      const duration = match[2] + match[3];
      if(match.index <= at && [match[0], match[1] + duration, duration, duration + match[4]].includes(evidence)){
        if(at + evidence.length <= match.index + match[0].length) return match[0];
      }
    }
    return evidence;
  }
  function draftTitle(item, source){
    const title = clean(item.title, 240);
    if(quoted(source, title)) return title;
    const parts = item.titleParts;
    if(!title || !Array.isArray(parts) || parts.length < 2 || parts.length > 6) return "";
    const words = parts.map(part => norm(clean(part, 240)));
    if(norm(title) !== words.join("")) return "";
    const line = norm(source);
    let end = 0;
    for(const word of words){
      const at = word ? line.indexOf(word, end) : -1;
      if(at < 0) return "";
      end = at + word.length;
    }
    return title;
  }
  function interpretedDate(offset, source, dateText, base){
    if(offset?.direction !== "after" && offset?.direction !== "before") return "";
    const text = norm(clean(offset.durationText, 50));
    const duration = new RegExp("^(" + part + ")(" + relativeUnit + ")$").exec(text);
    if(!duration || !dateText.includes(text) || !draftDateEvidence(source, text) ||
       /左右|大约|大概|大致|不到|不足|至少|超过|之?内|范围|提前/.test(dateText)) return "";
    const amounts = dateText.match(new RegExp(part + "(?:" + relativeUnit + ")", "g"));
    if(amounts?.length !== 1) return "";
    const line = norm(source);
    if(line.indexOf(text) !== line.lastIndexOf(text)) return "";
    const before = offset.direction === "before";
    const tail = dateText.slice(dateText.indexOf(text) + text.length);
    if(before ? /^之?后/.test(tail) || new RegExp(remaining).test(dateText) : /^之?前/.test(tail)) return "";
    return relativeDate(base, duration[1], duration[2], before ? -1 : 1);
  }
  function timeEvidence(source, raw){
    if(!quoted(source, raw)) return "";
    const evidence = norm(raw);
    const line = norm(source);
    const at = line.indexOf(evidence);
    const before = line.slice(0, at);
    const after = line.slice(at + evidence.length);
    const prefix = /^(?:\d|[零一二三四五六七八九十两])/.test(evidence) ?
      /(?:凌晨|早晨|早上|上午|中午|下午|傍晚|晚上|晚间|夜间|夜里|今晚|明晚|昨晚|今早|明早)的?$/.exec(before)?.[0].replace(/的$/, "") || "" : "";
    const suffix = /[点时]$/.test(evidence) ?
      new RegExp("^(?:" + part + "分|半|一刻|三刻)").exec(after)?.[0] || ""
      : /:\d$/.test(evidence) ? /^\d/.exec(after)?.[0] || "" : "";
    return prefix + evidence + suffix;
  }
  function matchGroup(groups, hints){
    const key = text => norm(text).replace(/[·、/／,，_—-]/g, "");
    const words = hints.map(key).filter(Boolean);
    const exact = groups.filter(group => words.includes(key(group)));
    if(exact.length) return exact.length === 1 ? exact[0] : "";
    const near = groups.filter(group => words.some(word => word.length >= 2 && key(group).includes(word)));
    return near.length === 1 ? near[0] : "";
  }
  function previousGroup(groups, history, title, subject){
    const name = norm(title);
    const topic = norm(subject);
    const matches = new Set(history.filter(event => {
      if(event.demo || !groups.includes(event.group)) return false;
      const previous = clean(event.title, 240);
      return norm(previous) === name || topic.length >= 3 && quoted(previous, subject);
    }).map(event => event.group));
    return matches.size === 1 ? matches.values().next().value : "";
  }
  function subscriptionEvent(source, item){
    return item.category === "subscription" || /(?:会员|订阅)[^。；;\n]{0,80}(?:到期|过期|失效|续费)/.test(source);
  }
  function draftGroup(item, source, title, groups, history, subscription){
    if(/(?:不(?:用|要|必)?分组|保持未分组)/.test(source)) return {group:""};
    const text = clean(item.group, 50);
    const instruction = clean(item.groupInstruction, 80);
    const placement = /分组|归到|归入|归为|放进|放到|放入|放在|加到/;
    if(text && placement.test(source)){
      if(quoted(source, text)){
        const existing = groups.find(group => norm(group) === norm(text));
        if(existing) return {group:existing};
        if(text.length <= 12 && !/[\r\n]/.test(text) && quoted(source, instruction) && quoted(instruction, text) &&
           /(?:新建|创建)[^，。；;\n]*分组/.test(instruction) && !/新建日程|创建日程/.test(instruction)){
          return {group:text, createGroup:true};
        }
        const near = matchGroup(groups, [text]);
        if(near) return {group:near};
      }
      return {group:"", groupIssue:true};
    }
    const subject = clean(item.subject || item.titleParts?.[0], 120);
    const remembered = previousGroup(groups, history, title, quoted(source, subject) ? subject : "");
    if(remembered) return {group:remembered};
    const hints = Array.isArray(item.groupHints) ? item.groupHints.slice(0, 6).map(hint => clean(hint, 30)) : [];
    if(text) hints.push(text);
    if(subscription) hints.push(...subscriptionGroups);
    return {group:matchGroup(groups, hints)};
  }
  function excludeDueDay(item, source, mode, subscription){
    if(mode === "up") return false;
    const rules = source.match(/不?(?:按日历(?:算|计)?|(?:包含|计入|算上|含|算|计)到期(?:的)?当天)/g);
    if(rules?.length) return rules[rules.length - 1].startsWith("不");
    if((item.dayCount === "exclude" || item.dayCount === "calendar") && quoted(source, clean(item.dayCountText, 80))){
      return item.dayCount === "exclude";
    }
    return subscription;
  }
  function localDeadline(input, base, groups = [], history = []){
    if(input.length > 320) return null;
    const statement = input.trim().replace(/[。！!]+$/, "")
      .replace(/^(?:(?:请|帮我|麻烦你?)+\s*)?(?:记下|记录|添加|新建|新增)[：:\s]*/, "");
    // This path accepts one affirmative statement with one exact duration and one deadline.
    if(/[；;。！？!\r\n：:?]|(?:提前|大约|大概|最[多少]|不到|超过|至少|[天周日]左右|不[会含算计]|分组|归到|放[在入进]|筛选|过滤|只看|有没有|哪[些几张个项]|什么|多久|是否|是不是|或是|如果|而且|同时|原本|本来|以为|提醒我|记得|每[周天日月年]|凌晨|[上下中]午|[早晚]上|农历|阴历)/.test(statement) ||
       /^(?:(?:我想|我要)\s*)?(?:请|帮我|给我|查|找找|看看|搜(?:索|一下)|显示|列出|修改|更改|删除|取消|归档|延[长期]|推迟|等到|预计)/.test(statement)) return null;
    const duration = "(?<number>[０-９0-9〇零一二三四五六七八九十两]+)\\s*(?<unit>" + relativeUnit + ")";
    const left = "(?<remaining>" + remaining + ")\\s*" + duration;
    const after = duration + "之?后";
    const gap = "\\s*[，,]?\\s*";
    const subject = "(?<subject>[^，,]+?)";
    const action = soon + "(?<action>" + deadline + ")";
    const formats = [
      subject + gap + left + "\\s*" + action,
      subject + "(?<separator>" + gap + ")" + after + "\\s*" + action,
      left + gap + subject + "\\s*" + action,
      after + gap + subject + "\\s*" + action,
      "距离" + subject + "(?<action>" + deadline + ")" + gap + left
    ];
    const fields = formats.map(format => new RegExp("^" + format + "$").exec(statement)?.groups).find(Boolean);
    if(!fields) return null;
    const {number, unit} = fields;
    const title = fields.subject.trim().replace(/^我的\s*/, "").trim();
    if(!title || title.length + fields.action.length > 240 ||
       new RegExp(remaining + "|" + deadline + "|(?:[\\d０-９]+|[零一二三四五六七八九十两]+)[天周日月]").test(title)) return null;
    if(fields.separator !== undefined && (/[.．+＋−-]$/.test(title) ||
       (!fields.separator && /[\d０-９〇零一二三四五六七八九十两点]$/.test(title)))) return null;
    const value = relativeDate(base, norm(number), unit);
    if(!value) return null;
    const name = title + fields.action;
    const subscription = subscriptionEvent(name, {});
    const fromDays = !!fields.remaining;
    const target = subscription && fromDays ? shift(value, 1) : value;
    const group = previousGroup(groups, history, name, title) || (subscription ? matchGroup(groups, subscriptionGroups) : "");
    return {source:input, title:name, date:target, time:"", group,
      mode:"down", warnings:[], excl:subscription, fromDays};
  }
  function localStatement(input,base,groups = [],history = []){
    const deadline = localDeadline(input,base,groups,history);
    if(deadline) return deadline;
    const text = input.trim().replace(/[。！!]+$/,"")
      .replace(/^(?:(?:请|帮我|麻烦你?)\s*)?(?:记下|记一下|记录|添加|新建|新增)[：:\s]*/,"");
    if(text.length > 160 || /[，,；;。！？!?：:\r\n]|多久|多少|几天|吗|是否|是不是|会不会|对不对|如果|左右|大约|差不多|快[要到]|分组|备注|提前|想|打算|准备|计划|没有|还没|还未|不会|删除|修改|归档|置顶|查询|查找/.test(text)) return null;
    const amount = "(?<amount>" + part + ")\\s*(?<unit>" + relativeUnit + ")";
    const forms = [
      "(?<subject>.+?)\\s*(?:到现在|至今)?(?:已经|已|有|过去了)\\s*" + amount + "(?:了)?",
      "(?<subject>.+?)\\s*" + amount + "了",
      "(?<subject>.+?)(?:是|在|发生在)" + amount + "前",
      amount + "前\\s*(?:我)?(?<subject>.+)"
    ];
    const raw = text.normalize("NFKC");
    const matched = forms.map(form=>new RegExp("^" + form + "$").exec(raw)?.groups).find(Boolean);
    if(!matched) return null;
    const title = matched.subject.trim().replace(/^(?:距离|距)/,"").replace(/^我的?/,"")
      .replace(/^(?:上一次|上次)/,"").trim();
    if(!title || /^(?:还|现在|之前|今天|昨天|明天|那是|这是|有了|是)$/.test(title) ||
       /(?:还有|还剩|再|超过|不到|至少)$|没|(?:[.．+＋−-]|[0-9〇零一二三四五六七八九十两点])$/.test(title) ||
       /到期|截止|失效|过期|[0-9〇零一二三四五六七八九十两]+(?:天|周|个月)/.test(title)) return null;
    const date = relativeDate(base,matched.amount,matched.unit,-1);
    if(!date) return null;
    const group = previousGroup(groups,history,title,title);
    return {source:input,title,date,time:"",group,mode:"up",warnings:[],excl:false,fromDays:true};
  }
  function drafts(data, input, base, groups, history = []){
    if(!Array.isArray(data?.events)) return [];
    return data.events.flatMap(item => {
      if(!item || typeof item !== "object") return [];
      const source = clean(item.source, 800);
      if(!quoted(input, source)) return [];
      const title = draftTitle(item, source);
      if(!title) return [];
      const dateText = draftDateEvidence(source, clean(item.dateText, 50));
      const timeText = timeEvidence(source, clean(item.timeText, 45));
      const modeText = clean(item.modeText, 60);
      let mode = quoted(source, modeText) && /正数|累计|开始|起算/.test(modeText) ? "up"
        : quoted(source, modeText) && /自动/.test(modeText) ? "auto" : "down";
      const subscription = subscriptionEvent(source, item);
      const grouping = draftGroup(item, source, title, groups, history, subscription);
      const excl = excludeDueDay(item, source, mode, subscription);
      const supportedDate = dateText && !/农历|阴历/.test(source);
      let value = supportedDate ? date(dateText, base, mode) : "";
      const inferred = !value && supportedDate ? interpretedDate(item.offset, source, dateText, base) : "";
      if(inferred) value = inferred;
      if(value && item.offset?.basis === "elapsed" && item.offset.direction === "before" &&
         (inferred || dateText && /前$/.test(dateText))) mode = "up";
      const fromDays = !!value && (new RegExp("^" + remainingDeadline + "$").test(dateText) ||
        !!inferred && item.offset?.basis === "remaining" && item.offset.direction === "after");
      if(excl && fromDays) value = shift(value, 1);
      const clock = timeText ? time(timeText) : "";
      const warnings = [];
      const weekday = /(星期|礼拜|周)([一二三四五六日天])/.exec(source);
      if(value && weekday && !/周|星期|礼拜/.test(dateText)){
        const actual = WEEK[new Date(value + "T00:00:00Z").getUTCDay()];
        if(actual !== (weekday[2] === "天" ? "日" : weekday[2])){
          value = "";
          warnings.push("日期与星期不一致，请核对");
        }
      }
      if(!value && !warnings.length) warnings.push("请选择日期");
      if(value && inferred) warnings.push("请核对根据原文推算的日期");
      if(value && value.slice(0, 4) !== base.slice(0, 4) && /^(?:\d{1,2}[-/.]\d{1,2}|[\d一二三四五六七八九十]+月)/.test(norm(dateText))) warnings.push("原文未写年份，请核对");
      if(/每(?:天|日|周|星期|月|年)/.test(source)) warnings.push("请核对单次日程的日期");
      const dateParts = source.match(/\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|[\d一二三四五六七八九十]+月[\d一二三四五六七八九十]+[日号]/g);
      if(dateParts && new Set(dateParts.map(norm)).size > 1) warnings.push("同段原文有多个日期，请核对");
      if((timeText || /\d{1,2}[:：]\d{1,2}|[上下中]午|[早晚]上|凌晨/.test(source)) && !clock) warnings.push("时刻待核对");
      const note = clean(item.note, 500);
      const colorText = clean(item.colorText, 50);
      const pinText = clean(item.pinText, 50);
      const color = Object.hasOwn(palette, item.color) && quoted(source, colorText) && palette[item.color].test(colorText)
        && !/不要|不用|别用|不选/.test(colorText) ? item.color : "";
      const pinned = quoted(source, pinText) && /置顶|最上面|顶部|排第一/.test(pinText) &&
        !/取消|不要|不用|别|不置顶/.test(pinText);
      return [{source, title, date:value, time:clock, ...grouping, mode, warnings, excl:mode === "up" ? false : excl, fromDays,
        note:quoted(source, note) ? note : "", color, pinned}];
    });
  }
  const repairReasons = Object.freeze({
    intent:"未能判定当前请求对应的站内操作",
    evidence:"模型给出的条件引用在原句中找不到",
    window:"日期或天数条件缺失、冲突或格式不完整",
    filters:"日程筛选条件缺失、冲突或无法组合",
    draft:"没有可核对的新建草稿",
    details:"现有操作缺少可核对的目标或参数"
  });
  class InterpretationError extends Error {
    constructor(code, message){
      super(message || repairReasons[code]);
      this.code = code;
    }
  }
  const archiveItems = "(?:日程|卡片|记录|事项)";
  const archivePlace = "(?:里面|里边|里|中|内)";
  const archivedItems = "(?:已)?归档(?!(?:的)?(?:日期|时间))(?:区" + archivePlace + "?|" + archivePlace + ")?(?:的)?" + archiveItems + "?";
  const scopeRead = "(?:看(?:看|一下)?|查(?:找|一下)?|显示|展示|列出|浏览)";
  const excludeArchive = new RegExp([
    "(?:未|没(?:有)?|尚未)归档(?:的)?" + archiveItems + "?",
    "(?:(?:先)?(?:不|不要(?:再)?|别(?:再)?|不想|不用)" + scopeRead + "|(?:先)?(?:排除|去掉|跳过|过滤掉|不(?:要)?(?:包含|包括|含有|含)))" + archivedItems,
    "(?:把)?(?:已)?归档(?:的" + archiveItems + "?|" + archiveItems + ")(?:就)?(?:先)?(?:不看|别看|不要(?:看)?|排除|去掉|跳过)",
    "(?:只|仅)" + scopeRead + "?(?:主页|首页)(?:上|里)?(?:的)?" + archiveItems + "?"
  ].join("|"));
  const includeArchive = new RegExp("(?:含|包含|包括|带上|加上|连同?|也" + scopeRead + ")" + archivedItems +
    "|(?:把)?" + archivedItems + "也(?:一起)?(?:算(?:上|进去|进来)?|计入|查|看)|所有范围");
  const onlyArchive = /归档(?:区(?:里面|里边|里|中|内)?|里面|里边|里|中|内|的)|已归档/;
  const archiveModifier = new RegExp([excludeArchive.source,includeArchive.source,onlyArchive.source].join("|"),"g");
  const archiveFollow = new RegExp("^(?:(?:只|仅)?" + scopeRead + "?(?:" + excludeArchive.source + ")|(?:" +
    includeArchive.source + ")|(?:(?:只|仅)" + scopeRead + "|只要)" + archivedItems +
    "|(?:" + onlyArchive.source + ")(?:的)?" + archiveItems + "?)$");
  const archiveLabel = new RegExp("^" + archivedItems + "$");
  const archiveLocationStart = /^归档(?:区|里面|里边|里|中|内)(?!时间|日期)/;
  function sourceScope(input){
    if(excludeArchive.test(input)) return "active";
    if(includeArchive.test(input)) return "all";
    return onlyArchive.test(input) ? "archived" : "active";
  }
  function selection(input){
    const state = /已过期|已经过期|逾期|已到期/.test(input) ? "overdue" :
      /正数|已累计|累计/.test(input) ? "up" : /倒数|到期|截止/.test(input) ? "due" : "";
    const unpinned = /未置顶|不置顶|没(?:有)?置顶/.test(input);
    return {scope:sourceScope(input),state,unpinned,pinned:!unpinned && /置顶/.test(input)};
  }
  const quotedKeyword = /「[^」]*」|『[^』]*』|“[^”]*”|"[^"]*"|'[^']*'/g;
  const exclusionOperator = /(?:不要(?:再)?|别(?:再)?|不(?:想|希望|需要|用)?)(?:包含|包括|含有|带有|含|看(?:到|见)?|显示|展示|查找|查|列出|列|算(?:上|进去)?|出现|留下|保留)|(?:排除|去掉|剔除|过滤掉)(?:包含|包括|带有|含有|含)?/;
  const literalTitlePrefix = /(?:叫(?:作|做)?|名为|题为|名字是|标题是|名称为)$/;
  const archiveExclusionHead = new RegExp("^(?:" + excludeArchive.source + ")");
  const postfixExclusion = /^(?:把|将)(.+?)(?:从(?:结果|列表)里)?(?:去掉|剔除|排除|过滤掉)$/;
  const outsideQuotes = text=>text.replace(quotedKeyword,part=>" ".repeat(part.length));
  function splitKeywords(text,separator){
    const parts = [];
    let from = 0;
    for(const match of outsideQuotes(text).matchAll(separator)){
      parts.push(text.slice(from,match.index));
      from = match.index + match[0].length;
    }
    return [...parts,text.slice(from)];
  }
  function exclusionWords(raw){
    const phrase = raw.replace(/^(?:(?:标题|名称)(?:中|里)?)?(?:包含|含有|带有|含)/,"");
    const terms = splitKeywords(phrase,/、|或者|以及|或|和/g);
    if(!terms.length || terms.length > 8 || /同时|都(?:含|有)|其中一个/.test(outsideQuotes(phrase))) return [];
    const words = terms.map(rawTerm=>{
      const term = rawTerm.replace(/[吧呢呀啊吗]$/,"").replace(/的(?:卡片|日程|事项|记录)?$/,"");
      const quoted = /^[「『“"'](.+)[」』”"']$/.exec(term);
      if(quoted) return quoted[1].length <= 50 ? quoted[1] : "";
      if(!/^[\p{L}\p{N}_.+&-]{1,50}$/u.test(term) ||
         /(?:分组|归档|置顶|到期当天|以外|之外)$|^(?:这|那|它|刚才|全部|所有)(?:些|条|张|组)?$/.test(term) ||
         /^(?:没有|没带|未含|不带)/.test(term) || timeExpressions(term).length) return "";
      return term;
    });
    return words.every(Boolean) ? words : [];
  }
  function keywordExclusions(input){
    const terms = [];
    let invalid = false;
    const clauses = splitKeywords(norm(input).replace(/[?!。！？]+$/g,""),/[,，;；。]/g);
    const remaining = clauses.map(clause=>{
      const visible = outsideQuotes(clause);
      const marker = exclusionOperator.exec(visible);
      if(!marker || archiveFollow.test(visible)) return clause;
      const start = visible.slice(0,marker.index);
      if(literalTitlePrefix.test(start) || /(?:取消|撤销|不|不要|别)$/.test(start)) return clause;
      const archive = archiveExclusionHead.exec(visible.slice(marker.index));
      if(archive){
        const rest = visible.slice(marker.index+archive[0].length);
        if(exclusionOperator.test(rest) || /^(?:和|与|或|以及|、)/.test(rest)) invalid = true;
        return clause;
      }
      // Reject a second directive in the same clause until its boundary is explicit.
      const postfix = postfixExclusion.exec(clause);
      const tail = postfix?.[1] || clause.slice(marker.index+marker[0].length);
      const extracted = exclusionOperator.test(outsideQuotes(tail)) ? [] : exclusionWords(tail);
      if(!extracted.length) invalid = true;
      terms.push(...extracted);
      return postfix ? "" : clause.slice(0,marker.index);
    }).filter(Boolean).join("，");
    return {terms:[...new Set(terms)],remaining,invalid};
  }
  function keywordFollow(input,previous,base,groups){
    if(input.length > 300) return null;
    const source = norm(input).replace(/[?!。！？]+$/g,"");
    const current = previous?.matchPlan || previous?.plan;
    const undo = /^(?:(?:那|就|请|帮我)+)?(?:取消|撤销|不再)排除(.+)$/.exec(source);
    const parsed = undo ? {terms:exclusionWords(undo[1]),remaining:"",invalid:false} : keywordExclusions(source);
    if(!undo && !parsed.terms.length && !parsed.invalid) return null;
    const rest = parsed.remaining
      .replace(/^(?:(?:那(?:就)?|就|请|帮我|我|先|也|再|这次|这回|刚才(?:的)?(?:结果|那组|那些)?)[，,]?)*/,"")
      .replace(/^(?:其他|其余)(?:条件)?(?:都)?(?:照旧|不变)$/,"");
    const scoped = rest ? scopeQuery(rest,previous) : null;
    const followed = rest && base && !scoped ? followQuery(rest,base,groups,previous) : null;
    if(rest && !scoped && !followed) return null;
    if(followed?.message) return followed;
    if(parsed.invalid || !parsed.terms.length) return {intent:"clarify",message:"请告诉我要排除哪几个标题词，例如「不包含烫发」。"};
    if(!current && !scoped) return {intent:"clarify",message:"你想从哪组日程里调整排除条件？"};
    const before = current?.excludeTerms || [];
    const exclusions = undo ? before.filter(term=>!parsed.terms.includes(term)) : [...new Set([...before,...parsed.terms])];
    const criteria = {...(followed?.plan || current || scoped.plan),excludeTerms:exclusions,answer:""};
    if(scoped) criteria.scope = scoped.plan.scope;
    const matchPlan = {...criteria,summary:querySummary(criteria)};
    const ids = previous?.plan?.ids;
    const plan = ids && !undo && !scoped && !followed ? {...matchPlan,ids,terms:[]} : matchPlan;
    return {intent:"query",plan,matchPlan};
  }
  const subscriptionWords = /会员(?:(?:和|与|及|或|、)?订阅|服务|续费)?|订阅(?:会员|服务|续费)?|续费/;
  const subscriptionLabel = new RegExp("^(?:" + subscriptionWords.source + ")(?:的)?(?:日程|事项|卡片|记录)?$");
  function subscriptionPlan(){
    const plan = {scope:"active",category:"subscription",terms:[],duration:null,presentation:"list"};
    return {...plan,summary:querySummary(plan)};
  }
  // Separate instructions about the answer from predicates on a card.
  // Parse presentation constraints in their own channel. Quoted titles, literal
  // title predicates and subscription subjects must survive verbatim.
  const quotation=/「[^」]*」|“[^”]*”|"[^"]*"|『[^』]*』/g;
  function unquote(text){return text.replace(quotation,m=>" ".repeat(m.length));}
  function presentationRequest(source,hints=[]){
    const text=String(source), masked=unquote(text);
    const omit=new Set(),only=new Set(),spans=[];
    const subjects={
      money:"续费金额|金额试算|花多少钱|花了多少|多少钱|价钱|费用|金额|花费|花销|开销|价格|预算|试算|支出|总价|钱数|钱",
      compare:"数量对比|月份对比|对比图|比较图|对比",
      count:"数量|总数|条数|个数|数目|几项|多少项|几条|多少条|几个|多少个|数字",
      list:"明细清单|清单|列表|明细|详情",
      chart:"柱状图|折线图|环形图|热力图|图表|图形|图|日历",
      text:"文字|结论"
    };
    const names=Object.values(subjects).join("|");
    const verb="(?:告诉|保留|展示|显示|列出|计算|统计|比较|对比|分析|提到|涉及|考虑|提供|返回|汇总|给|看|查|算|报|提|要|用|画|列|做|管|说|谈|讲|出)";
    const directive=new RegExp("(不要再|不要|不用|无需|不必|不想|无须|先别|别|不|仅需|只想|只需|只要|仅|只|光)(?:再|给我|帮我|去)?(?:"+verb+"(?:一下|我|出|了)?){0,2}((?:会员|订阅)?)(?:的)?("+names+")(?=$|[，,；;。！!？?\\s、]|也不|就好|即可|就行|了|的图表|而是|只|光|但|吧|哈|呢|跟|和|也别)","g");
    for(const match of masked.matchAll(directive)){
      const [all,op,subject,noun]=match;
      if(/(?:标题|名称|名字)(?:叫|为|含|包含|带有)?$/.test(masked.slice(0,match.index)))continue;
      const key=Object.keys(subjects).find(k=>subjects[k].split("|").includes(noun));
      if(!key)continue;
      (/^(只|仅|光)/.test(op)?only:omit).add(key);
      spans.push([match.index,match.index+all.length,subject]);
    }
    // A model may annotate a paraphrase. Never use an annotation to erase
    // a title, time window or explicit record exclusion.
    for(const hint of Array.isArray(hints)?hints.slice(0,6):[]){
      if(!hint||!Object.hasOwn(subjects,hint.field)||!["omit","only"].includes(hint.mode)||typeof hint.quote!=="string")continue;
      const quote=hint.quote,i=masked.indexOf(quote);
      if(i<0||/(?:标题|名称|名字)(?:叫|为|含|包含|带有)?$/.test(masked.slice(0,i))||!quote.trim()||quote.length>36||/标题|名称|含有|排除|除了|归档|分组|置顶|[0-9]|周|月|天|日期/.test(quote))continue;
      if(!new RegExp(subjects[hint.field]).test(quote))continue;
      if(hint.mode==="omit"?!/不|别|免|省略|去掉|无需|无须/.test(quote):!/只|光|仅|就|即可|就好/.test(quote))continue;
      (hint.mode==="only"?only:omit).add(hint.field);
      if(!/会员|订阅|续费/.test(quote)&&/^(?:不|别|无需|无须|先别)/.test(quote))spans.push([i,i+quote.length,""]);
    }
    let data=text;
    for(const [lo,hi,keep] of spans.sort((a,b)=>b[0]-a[0])){
      data=data.slice(0,lo)+keep.padEnd(hi-lo," ")+data.slice(hi);
    }
    const count=only.has("count")||/(?:只|仅)(?:需|想|要)?(?:告诉我|查|看|回答|统计|知道)[^，,；;。!?！？]{0,36}(?:多少[条个项张]|几[条项张个]|总数|数量(?!对比))/.test(masked);
    if(/只(?:要|需|想)?(?:给我)?列出|只列一下/.test(masked))only.add("list");
    const simple=count||only.has("list")||only.has("text");
    return {data,omit,only,count,simple,hideMoney:omit.has("money")||simple,
      hideCharts:simple||omit.has("chart")||omit.has("compare")||only.has("money"),
      hideList:count||only.has("text")||omit.has("list")||only.has("money")};
  }
  function subscriptionKind(event){
    const title=event.title||"";
    if(/^(?:提醒|复习) · /.test(title))return "no";
    const explicit=[title,event.note].join(" ").replace(/(?:已)?(?:关闭|取消|停用|未开通)自动续费/g,"手动续费");
    const evidence=[explicit,event.group].join(" ");
    if(!/订阅|会员|续费|年卡|季卡|月卡|扣款|续订|自动续|vip|plus|\bpro\b/i.test(evidence))return "no";
    if(/退款|已退|已取消|已失效|注销|已终止|已退订|取消订阅|不再续|退费|续费失败|扣款失败|已停用|会员(?:卡)?(?:大会|会议|活动|名单|生日|交流群|群聊|群|登记|招募|培训|制度|权益)/.test(explicit))return "maybe";
    return /订阅|会员|续费/.test(evidence)?"yes":"maybe";
  }
  function isSubscription(event){
    return subscriptionKind(event)==="yes";
  }
  function filterView(input){
    const text = norm(input).replace(/[。！？!?]+$/g,"")
      .replace(/^(?:请|麻烦你?|帮我|能不能|能否|可以|给我|我想)+/,"");
    if(/^(?:删除|删掉|修改|编辑|改名|新建|新增|添加|记录)/.test(text)) return null;
    const target = /(?:在|到|去|进(?:入)?|打开|切(?:换)?到|放(?:到|在|进)|用)(?:筛选结果页(?:面)?|筛选(?:界面|页面|页|视图)|筛选里)/.exec(text);
    if(!target || /(?:先别|别|不用|无需|不要|不必)$/.test(text.slice(0,target.index))) return null;
    const before = text.slice(0,target.index).replace(/^把/,"");
    const after = text.slice(target.index+target[0].length);
    if(/(?:删掉|删除|改成|改为|新建|添加|移入|移动到)$/.test(before) ||
       /^(?:里|中)?(?:删掉|删除|修改|新建|添加|置顶|归档(?!区|的))/.test(after)) return null;
    const action = /^(?:里|中)?(?:给我|让我|帮我)?(?:看(?:看|一下)?|查看|打开|显示|展示|列出|呈现|浏览)?/;
    const subject = (before.replace(/^(?:查看|看看|看一下|显示|展示|列出)/,"") + after.replace(action,""))
      .replace(/[吧呢吗啊]+$/,"");
    const reference = /^(?:(?:这些|那些|刚才(?:的)?|刚查到的|上(?:一)?轮(?:的)?|上一条(?:回复)?(?:的)?|上面(?:的)?|当前(?:的)?|这次(?:的)?)(?:查到的)?(?:结果|列表|日程|卡片|事项)?|结果|列表)?$/;
    return {subject:reference.test(subject) ? "" : subject};
  }
  const filterRequest = /^(?:(?:请|帮我|麻烦|给我)+)?(?:筛选|过滤|只看|仅看|只显示|仅显示)/;
  const countQuestion = /(?:有|共|总共|一共|是)(?:多少|几)(?:条|项|个|张)|(?:日程|安排|事项)(?:的)?(?:总数|数量)|一共(?:多少|几)/;
  const groupPlace = "(?:里面|里边|之中|当中|里|中|内|下)";
  const groupTail = "(?:(?:这(?:个)?)?分组(?:" + groupPlace + ")?|(?:这(?:个)?)?组" + groupPlace + "|" + groupPlace + ")";
  const groupLead = /^(?:(?:请问|请|帮我|麻烦|给我|我想(?:知道|看)?|看看|查看|查一下|查|找|看|列出|显示|筛选|过滤|只|仅|统计|数一下|数|在|从|的|含归档|包括归档|归档区|已归档|未归档|未置顶|已置顶|置顶|[：:,，、和与及]))*$/;
  const groupQuotes = "[「『“\"《]?(NAME)[」』”\"》]?";
  const escapePattern = text => text.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");

  function queryGroup(input, groups, continuation = false){
    const text = norm(input), names = new Map(), aliases = new Map();
    // Full names take precedence over the colloquial use of 记录 as a suffix.
    for(const group of groups){
      const name = norm(group);
      if(!name) continue;
      const alias = name.endsWith("记录") ? name.slice(0,-2) : name + "记录";
      if(!text.includes(name) && !text.includes(alias)) continue;
      names.set(name,[...(names.get(name) || []),group]);
      if(alias.length >= 2 && text.includes(alias)) aliases.set(alias,[...(aliases.get(alias) || []),group]);
    }
    const options = new Map([...aliases,...names]);
    const namePattern = [...options.keys()].sort((a,b)=>b.length-a.length).map(escapePattern).join("|");
    const references = [];
    const bareName = continuation && [text,text.replace(/的$/,"")]
      .map(value=>value.replace(/^[「『“"《]|[」』”"》]$/g,"")).find(name=>options.has(name));
    if(bareName){
      references.push({start:0,end:text.length,name:bareName});
    }else if(namePattern){
      const name = groupQuotes.replace("NAME",()=>namePattern);
      const pattern = new RegExp("分组[:：]?" + name + "(?:" + groupPlace + "|(?=$|[的有共，,。？?]))|" +
        name + "(?:" + groupTail + "|(?=的(?:日程|安排|事项|卡片|事件)))","g");
      const calendar = timeExpressions(text);
      for(const match of text.matchAll(pattern)){
        const prefix = text.slice(0,match.index).split(/[，,。；;：:、和与及]/).at(-1);
        const lead = timeExpressions(prefix).reduce((part,date)=>part.replace(date,""),prefix);
        if(groupLead.test(lead) && !calendar.some(date=>date === match[0] ||
           !/[「『“"《]|分组|组内/.test(match[0]) && date.startsWith(match[0]))){
          references.push({start:match.index,end:match.index + match[0].length,name:match[1] || match[2]});
        }
      }
    }
    if(references.length){
      const matches = [...new Set(references.flatMap(ref=>options.get(ref.name)))];
      const rest = references.reduceRight((result,{start,end})=>result.slice(0,start) + result.slice(end),text);
      const another = new RegExp("^[和与及、][^，,？?]+?" + groupTail + "(?=各|分别|一共|共有|有)").test(rest) ||
        continuation && /[和与及、](?:各|分别)/.test(rest);
      const message = matches.length > 1 ? "你想查哪个分组？「" + matches.join("」、「") + "」。" :
        another ? "请确认这次要查的一个分组。" : "";
      return {group:matches.length === 1 ? matches[0] : "", rest, message};
    }

    // A named container in a standalone group question must not turn into a search across the whole site.
    const plain = {group:"",rest:text,message:""};
    const unknown = new RegExp("^(.+?)" + groupTail + "(?=的?(?:有|共|一共|总共|日程|安排|事项|卡片|事件)" +
      (continuation ? "|$" : "") + ")").exec(text);
    if(!unknown) return plain;
    const end = unknown[0].length;
    // A time limit can end with 内 too, including after a lead such as 请问 or 归档区里.
    if(timeExpressions(text).some(date=>{
      const start = text.lastIndexOf(date,end - 1);
      return start !== -1 && end <= start + date.length;
    })) return plain;
    const name = unknown[1].replace(/^(?:(?:请问|帮我|麻烦|给我|我想知道|查一下|查看|查|看一下|看|统计|从|在))+/g,"")
      .replace(/^[「『“"《]|[」』”"》]$/g,"");
    if(!name || /^(?:归档区|已归档|未归档|标题|名称|备注|日历|日程|所有|全部|历来|这里|这|这个|此|网站|本网站|app)$/.test(name) ||
       timeExpressions(name).length) return plain;
    return {group:"",rest:text.slice(end),message:"没有找到「" + name + "」分组。请确认分组名。"};
  }
  function queryWindow(input, base, fields, state){
    const expressions = timeExpressions(input);
    const weekday = text=>/^(?:周|星期|礼拜)([一二三四五六日天])$/.exec(text);
    const explicit = expressions.length === 2 && expressions.find(text=>/月|[0-9]{4}[-/.]/.test(text) &&
      date(text,base) && expressions.some(other=>other !== text && weekday(other)));
    const dayText = explicit && weekday(expressions.find(text=>text !== explicit))[1].replace("天","日");
    const sameDay = explicit && WEEK[new Date(date(explicit,base) + "T00:00:00Z").getUTCDay()] === dayText;
    const [first, ...extra] = sameDay ? [explicit] : expressions;
    if(extra.length || new RegExp("(?:[.负−-]" + part + "|" + part + "[.]" + part + ")(?:" + windowUnit + ")").test(norm(input))){
      throw new InterpretationError("window","请确认这次要查的一个时间范围。");
    }
    // Use the complete expression from the user's words if the model gave a suffix or put it in another field.
    if(first && fields.some(text=>text && !first.includes(text) && !(sameDay && weekday(text)))){
      throw new InterpretationError("window","请确认要查的日期范围或天数。");
    }
    const text = first || [...new Set(fields.filter(Boolean))].join(" ");
    if(!text) return {dates:null,duration:null,text:""};
    const count = windowDays(text);
    if(count !== null && (state === "due" || state === "up") &&
       // An explicit rolling calendar period starts with words like 未来 or 过去.
       (!first || new RegExp("^(?:" + windowLimitToken + ")$").test(text))){
      return {dates:null,duration:count,text};
    }
    const dates = range(text,base);
    if(!dates) throw new InterpretationError("window","请确认要查的起止日期，或说清要查未来还是过去几天。");
    return {dates,duration:null,text};
  }
  function query(data, input, base, groups, strict = false){
    try{ return queryPlan(data,input,base,groups); }
    catch(error){ if(!strict && error instanceof InterpretationError && error.code !== "evidence") return null; throw error; }
  }
  function queryPlan(data,input,base,groups,refining = false){
    const q = data?.query;
    const subject = filterView(input)?.subject || input;
    const groupRef = queryGroup(subject,groups);
    if(groupRef.message) throw new InterpretationError("filters",groupRef.message);
    const excluded = keywordExclusions(groupRef.rest);
    if(excluded.invalid || Array.isArray(q?.excludeTerms) &&
       q.excludeTerms.some(term=>typeof term !== "string" || !excluded.terms.includes(norm(term)))){
      throw new InterpretationError("filters","请明确要排除的标题词语。");
    }
    const conditions = excluded.terms.length ? excluded.remaining : groupRef.rest;
    const excludesArchived = excludeArchive.test(conditions);
    const otherConditions = conditions.replace(new RegExp(excludeArchive.source,"g"),"");
    if(!q || typeof q !== "object" || Array.isArray(q) || q.unsupported === true ||
       /排除|除了|或者|或是|不要|不(?:想|希望|需要)|不含到期当天|(?:^|[,，。；]|请|先|再|就)别/.test(outsideQuotes(otherConditions))){
      throw new InterpretationError("filters","请先说清这次要查的一组条件，我可以按日期、分组或卡片状态查找。");
    }
    const get = (v, max, source = input) => {
      if(v === undefined || v === null || v === "") return "";
      const text = clean(v, max);
      if(!text || !quoted(input, text)) throw new InterpretationError("evidence","请确认日程名称或查询条件。");
      return quoted(source,text) ? text : "";
    };
    const windowText = get(q.windowText ?? q.window?.text, 100,conditions);
    const durationText = get(q.durationText, 75,conditions);
    const rangeText = dateEvidence(conditions, get(q.rangeText, 100,conditions));
    const groupText = groupRef.group ? "" : get(q.group, 50);
    const matchingGroups = groupText ? groups.filter(group=>norm(group) === norm(groupText)) : [];
    if(groupText && matchingGroups.length !== 1) throw new InterpretationError("filters",matchingGroups.length ?
      "有多个相似的分组，请确认分组名。" : "没有找到「" + groupText + "」分组。请确认分组名。");
    const group = groupRef.group || matchingGroups[0] || "";
    let terms = Array.isArray(q.terms) ? q.terms.slice(0, 8).map(term=>get(term, 50,conditions)).filter(Boolean) : [];
    const question = /^(?:(?:还(?:有|剩)|剩余|已过)\s*)?(?:几|多少)(?:个)?(?:天|日|周|星期)(?:到期|过期|截止)?$/;
    const asksTime = text => question.test(norm(text)) || /^(?:什么时候|啥时候|何时|几时|哪(?:一)?天)$/.test(norm(text));
    const selected = selection(conditions);
    const stateText = get(q.stateText,60,conditions), pinText = get(q.pinText,60,conditions);
    const scopeText = group ? clean(q.scopeText,60) : get(q.scopeText,60);
    const scopeWord = quoted(conditions,scopeText) && (excludeArchive.test(scopeText) || sourceScope(scopeText) !== "active") ? scopeText : "";
    const state = selected.state || (stateText && /^(?:due|up|overdue)$/.test(q.state) ? q.state : "");
    const scope = selected.scope;
    const unpinned = selected.unpinned || !selected.pinned && !!pinText && q.pin === "unpinned";
    const pinned = !unpinned && (selected.pinned || !!pinText && q.pin === "pinned");
    if(!group && !excludesArchived && q.scope && q.scope !== scope && !(q.scope === "active" && scope !== "active") ||
       q.pinned === true && !pinned && !unpinned){
      throw new InterpretationError("filters","请确认是否要包含归档或置顶的日程。");
    }
    const window = queryWindow(conditions,base,[windowText,rangeText,durationText].filter(text=>text && !asksTime(text)).map(norm),state);
    terms = [...new Set(terms)].filter(term=>{
      const t = norm(term);
      const generic = /^(?:我的?|全部|所有|的)?(?:日程|安排|事项|事件|卡片)$/;
      if(generic.test(t) && !/叫|名称|标题/.test(input)) return false;
      if(window.text && (window.text.includes(t) || t.startsWith(window.text) && generic.test(t.slice(window.text.length)))) return false;
      if([stateText,scopeWord,pinText].some(text=>text && norm(text) === t)) return false;
      if((scope !== "active" || excludesArchived) && (archiveLabel.test(t) || archiveFollow.test(t)) &&
         !/叫|名称|标题/.test(conditions)) return false;
      return !groupText || t !== norm(groupText);
    });
    const categoryText = get(q.categoryText,60,conditions);
    const category = subscriptionLabel.test(norm(subject).replace(/^(?:我的|所有|全部)+/,"")) ||
      q.category === "subscription" && subscriptionLabel.test(norm(categoryText)) ||
      terms.some(term=>subscriptionLabel.test(norm(term)) && !/叫|名称|标题/.test(conditions)) ? "subscription" : "";
    if(category) terms = terms.filter(term=>!subscriptionLabel.test(norm(term)));
    // A requested fact is separate from the conditions used to find its card.
    const answerText = get(q.answerText,80,conditions);
    const detail = namedQuestion(conditions,terms);
    const answerKind = /^(?:date|remaining|latest|time|weekday|group)$/.test(q.answer) ? q.answer : "";
    const modelAnswer = answerKind && !nonDetailQuestion.test(conditions) && !countQuestion.test(conditions) &&
      (answerText && (detailRequest.test(answerText) || asksForDetail.test(conditions)) ||
       answerKind === "remaining" && (detail || /(?:啥|什么)时候要续/.test(conditions))) ? answerKind : "";
    const timeRequested = state === "due" && [durationText,rangeText,windowText].some(asksTime);
    let answer = detail === "latest" || detail === "remaining" ? detail : modelAnswer || (timeRequested ? "remaining" : detail);
    if(!terms.length && answerKind && !countQuestion.test(conditions) && detailRequest.test(conditions)){
      answer = answerKind;
    }
    if(answer && !terms.length){
      if(!window.text) throw new InterpretationError("filters","你想查哪条日程？");
      answer = "";
    }
    const finalState = state || (answer === "remaining" ? "due" : "");
    const all = /全部(?:日程)?|所有(?:日程)?|^(?:请)?(?:查看|列出|看|显示)?(?:一下)?(?:我?的)?(?:有(?:哪些|什么))?日程[啊吗呢？?。]*$/.test(norm(subject));
    if(!refining && !finalState && !window.text && !group && !category && !terms.length && !pinned && !unpinned && scope === "active" && !all && !excludesArchived){
      throw new InterpretationError("filters","你想查哪段时间、哪个分组，或哪条日程？");
    }
    const presentationText = get(q.presentationText,70,conditions);
    const presentation = /最忙|(?:安排|日程|事情|事项)最多|最多(?:的)?(?:安排|日程|事情|事项)/.test(conditions) ? "busy" :
      /按天|逐日|(?:这|本|下|上)(?:周|个?月)怎么安排/.test(conditions) ? "agenda" :
      countQuestion.test(conditions) ? "count" :
      presentationText && /^(?:busy|agenda|count)$/.test(q.presentation) ? q.presentation : "list";
    if((presentation === "busy" || presentation === "agenda") && !window.dates){
      throw new InterpretationError("window","你想看哪段时间的安排？");
    }
    const plan = {scope,state:finalState,dates:window.dates,duration:window.duration,windowText:window.text,excludeTerms:excluded.terms,
      group,category,terms,pinned,unpinned,answer,presentation,
      birthday:terms.length === 1 && (norm(terms[0]) === "生日" || birthdayOwner(terms[0])) ?
        birthdayReference(conditions) || birthdayReference(terms[0]) : null};
    return {...plan,summary:querySummary(plan)};
  }
  function querySummary({scope,state,dates,duration,windowText,group,category,terms,excludeTerms,pinned,unpinned,resultLabel}){
    const labels = [];
    const stateLabels = {due:"倒数到期",up:"正数",overdue:"已过期"};
    if(resultLabel) labels.push(resultLabel);
    if(scope === "archived" || scope === "all") labels.push(scope === "archived" ? "归档区" : "含归档");
    if(state) labels.push(stateLabels[state] + (duration === null ? "" : " · " + windowText));
    if(dates) labels.push(dates[0] === dates[1] ? dates[0] : dates.join(" 至 "));
    if(group) labels.push("分组 " + group);
    if(category === "subscription") labels.push("会员或订阅");
    if(terms.length) labels.push(terms.join("、"));
    if(excludeTerms?.length) labels.push("排除标题含「" + excludeTerms.join("」、「") + "」");
    if(pinned || unpinned) labels.push(unpinned ? "未置顶" : "已置顶");
    return labels.join(" · ") || "全部未归档日程";
  }
  function localQuery(input, base, groups, inFilter = false){
    if(input.length > 300) return null;
    const ref = queryGroup(input,groups);
    const excluded = keywordExclusions(ref.rest);
    if(excluded.invalid) return null;
    if(excluded.terms.length) ref.rest = excluded.remaining;
    const times = timeExpressions(ref.rest);
    const category = subscriptionWords.exec(ref.rest)?.[0];
    const hasSubject = !!(ref.group || ref.message || category);
    const conciseRange = times.length === 1 && relativeWindow.test(times[0]);
    if((times.length !== 1 && (!hasSubject || times.length > 1)) ||
       !category && !conciseRange && !countQuestion.test(ref.rest) &&
       !/查|看|筛|列|统计|日程|安排|事项|卡片|事件|有(?:哪|什么|啥|几|多少)|最忙/.test(ref.rest)) return null;
    const subject = times.length ? ref.rest.replace(times[0],"") : ref.rest;
    const remainder = (category ? subject.replace(category,"") : subject)
      .replace(archiveModifier,"")
      .replace(/未置顶|不置顶|已置顶|置顶/g,"")
      .replace(/已经过期|已过期|逾期|已到期|倒数|到期|截止|正数|已累计|累计/g,"")
      .replace(/(?:一共|总共|共)?(?:有|是)?(?:几|多少)(?:条|项|个|张)|(?:日程|安排|事项)(?:的)?(?:总数|数量)|有哪些|有什么|有啥|怎么安排|日程最多|安排最多|哪一天|哪天|最忙|按天|逐日/g,"")
      .replace(/日程|安排|事项|卡片|事件/g,"");
    if(!/^(?:帮我|请问|请|想看|我想知道|给我|查|查看|看看|看|一下|列出|显示|找|统计|数|筛选|过滤|只|仅|在|从|我的|是|的|有|全部|所有|共|吧|呢|吗|啊|[？?。！!，,()])*$/.test(remainder)) return null;
    if(ref.message) return {intent:"clarify",message:ref.message};
    if(!inFilter && category && norm(input) === category) return null;
    const fields = category ? {category:"subscription",categoryText:category} : {};
    const plan = query({query:fields},input,base,groups);
    return plan ? {intent:filterRequest.test(norm(input)) ? "filter" : "query",plan} : null;
  }
  const queryFollowLead = /^(?:那(?:么)?(?:就)?(?:再看(?:看|一下)?|换(?:成|到)|改查)?|再看(?:看|一下)?|换(?:成|到)|改查)/;
  const pinFollow = /^(?:只看|仅看)?(?:未|不|没(?:有)?|已)?置顶(?:的)?$/;
  const listFollow = /^(?:有)?(?:哪些|什么|啥)(?:日程|安排|事项|卡片)?$/;
  function withScope(plan,scope){
    const scoped = {...plan,scope};
    return {...scoped,summary:querySummary(scoped)};
  }
  function scopeQuery(input,previous){
    if(input.length > 300) return null;
    const text = norm(input).replace(/[。！？!?]+$/g,"");
    const body = text.replace(/^(?:那(?:么)?|就|请问|请|麻烦(?:你)?|帮我|给我|我想|你|这次|这回|能不能|可不可以|再)+/,"");
    const bareScope = body.replace(/[吧呢啊吗呀]+$/,"").replace(/[,，](?:其他|其余)(?:条件)?(?:都)?(?:照旧|不变)$/,"").replace(/的了$/,"的");
    if(archiveFollow.test(bareScope) && (previous || bareScope !== "已归档")){
      return {intent:"query",plan:withScope(previous?.matchPlan || previous?.plan || {terms:[],presentation:"list"}, sourceScope(bareScope))};
    }
    // A destination supplies scope. The remaining words must describe a read, not a mutation or another subject.
    const read = /^(?:去|到|在|从)?(?:看一看|看一下|看看|查看一下|查看|看|查找|查一下|查|浏览|只看|列出|打开)?(?:去|到|在|从)?(归档(?:区(?:里面|里边|里|中|内)?|里面|里边|里|中|内)?|已归档的?)(.*)$/.exec(body);
    if(!read) return null;
    const [,place,tail] = read;
    if(place === "归档" && body === "归档") return null;
    const exists = /^(?:也|还|到底)?(?:没有|有没有|有吗|有么)(?:吗|么|呢|啊)?$/.test(tail);
    const lookThere = /^(?:看一看|看一下|看看|查看一下|查看|查一下|查|看)(?:吧|呢|啊|吗)?$/.test(tail);
    const list = /^(?:的)?(?:(?:全部|所有|有(?:哪些|什么|啥))?(?:日程|卡片|记录|事项))?(?:吧|呢|啊|吗)?$/.test(tail);
    if(!exists && !lookThere && !list) return null;
    const carriesSubject = exists || lookThere || /呢$/.test(tail) ||
      /^(?:去|到|在|从)/.test(body) && /^(?:吧|啊|吗)?$/.test(tail);
    const plan = carriesSubject && (previous?.matchPlan || previous?.plan) || {terms:[],presentation:"list"};
    return {intent:"query",plan:withScope(plan,"archived")};
  }
  function followQuery(input, base, groups, previous){
    if(!previous || input.length > 300) return null;
    const text = norm(input).replace(/[?!。！？]+$/g,"");
    if(!queryFollowLead.test(text) && !text.endsWith("呢")) return null;
    const subject = text.replace(queryFollowLead,"").replace(/呢$/,"");
    if(!subject) return null;
    const ref = queryGroup(subject,groups,true);
    if(ref.message) return {intent:"clarify",message:ref.message};
    const rest = ref.rest.replace(/的$/,"");
    const plan = {...(previous.matchPlan || previous.plan)};
    if(ref.group) plan.group = ref.group;

    if(archiveFollow.test(ref.rest)) plan.scope = sourceScope(ref.rest);
    else if(pinFollow.test(rest)){
      const {pinned,unpinned} = selection(rest);
      Object.assign(plan,{pinned,unpinned});
    }
    else if(/^(?:一共|总共|共)?(?:有|是)?(?:几|多少)(?:条|项|个|张)(?:日程|安排|事项|卡片)?$|^(?:日程|安排|事项)(?:的)?(?:总数|数量)$/.test(rest)){
      Object.assign(plan,{presentation:"count",answer:""});
    }else if(listFollow.test(rest)){
      Object.assign(plan,{presentation:"list",answer:""});
    }
    else if(rest && timeExpressions(rest).includes(rest)){
      const state = plan.presentation === "busy" || plan.presentation === "agenda" ? "" : plan.state;
      try{
        const window = queryWindow(rest,base,[],state);
        Object.assign(plan,{dates:window.dates,duration:window.duration,windowText:window.text});
      }catch(error){
        if(!(error instanceof InterpretationError)) throw error;
        return {intent:"clarify",message:error.message};
      }
    }else if(rest || !ref.group) return null;

    if(plan.group && !groups.includes(plan.group)){
      return {intent:"clarify",message:"上一轮的「" + plan.group + "」分组已找不到。你想换查哪个分组？"};
    }
    return {intent:previous.intent,plan:{...plan,summary:querySummary(plan)}};
  }
  function hasQueryReference(input){
    return /刚才|前面(?:的)?(?:那|结果)|之前(?:的)?(?:结果|那|查)|上(?:一)?轮|(?:这|那)(?:些|一组)|其余(?:条件)?(?:照旧|不变)/.test(norm(input));
  }
  function refineQuery(data,input,base,groups,previous){
    const current = previous?.matchPlan || previous?.plan;
    const text = norm(input);
    if(!current || !hasQueryReference(text) && !/^(?:那|再|只|仅|换|改查)|呢[?？。]*$/.test(text)){
      throw new InterpretationError("filters","你想在刚才的结果里调整哪项条件？");
    }
    const changed = queryPlan(data,input,base,groups,true);
    if(changed.terms.length || changed.category || changed.answer){
      throw new InterpretationError("filters","请说一下你想改变的筛选条件，或直接说要换查的日程。");
    }
    const delta = {};
    if(changed.excludeTerms.length) delta.excludeTerms = [...new Set([...(current.excludeTerms || []),...changed.excludeTerms])];
    if(changed.group) delta.group = changed.group;
    if(excludeArchive.test(text) || includeArchive.test(text) || onlyArchive.test(text)) delta.scope = changed.scope;
    if(changed.pinned || changed.unpinned) Object.assign(delta,{pinned:changed.pinned,unpinned:changed.unpinned});
    if(changed.windowText) Object.assign(delta,{dates:changed.dates,duration:changed.duration,windowText:changed.windowText});
    if(changed.state) delta.state = changed.state;
    if(changed.presentation !== "list" || /列(?:出来|给我看|一下)|展开(?:列表|清单)/.test(text)){
      Object.assign(delta,{presentation:changed.presentation,answer:""});
    }
    if(!Object.keys(delta).length) throw new InterpretationError("filters","你想缩小日期、切换分组，还是调整归档范围？");
    const plan = {...current,...delta};
    if(plan.group && !groups.includes(plan.group)) throw new InterpretationError("filters","上一轮的分组已找不到，请指定要查的分组。");
    return {...plan,summary:querySummary(plan)};
  }
  function reconcileDraft(local, drafts){
    if(drafts.length !== 1) return [local];
    const candidate = drafts[0];
    const inferredSubscription = local.mode === "down" && local.fromDays && !local.excl && candidate.excl;
    const expected = inferredSubscription ? shift(local.date,1) : local.date;
    return candidate.mode === local.mode && candidate.date === expected &&
      norm(candidate.title) === norm(local.title) ? drafts : [local];
  }
  const operationKinds = Object.freeze(["recall","refineQuery","retargetBirthday","change","reschedule","follow","agenda","busy","subscriptions","group","weekends"]);
  function commandRoute(data, input, local){
    if(local) return local.intent;
    if(data?.operation) return operationKinds.includes(data.operation.kind) ? data.operation.kind : "";
    const text = norm(input).replace(/^(?:请|帮我|给我|麻烦你?)+/,"");
    const directChange = /^(?:删除|删掉|移除|修改|更改|重命名|归档|置顶|取消置顶)/.test(text) && !archiveLocationStart.test(text) ||
      /^把.+(?:删了|删掉|删除|归档|移回主页|置顶|改(?:到|成|为)|移(?:进|到)|换成)/.test(text);
    if(directChange) return "";
    if(data?.intent === "lookup") return "lookup";
    return intent(data,input);
  }
  const nonDetailQuestion = /哪些|哪几|分别|各自|多久一次|相隔|相差|相比|对比|间隔|下一次|下回|下次|哪个先|谁先/;
  const dateQuestion = "什么时候|啥时候|何时|几时|哪(?:一)?[天日]|几月几(?:[号日])?|几号|周几|星期几|礼拜几|几点(?:钟)?|什么日期|什么时间";
  const countdownQuestion = remaining + "(?:多久|多长时间|(?:几|多少)(?:个)?(?:天|日|周|星期))";
  const detailRequest = new RegExp(dateQuestion + "|" + countdownQuestion + "|多少|多久|哪个(?:分)?组|具体(?:日期|时刻|时间)");
  const dateQuestions = new RegExp(dateQuestion + "|具体时间|(?:日期|日子|生日)(?:是)?多少");
  const countdownQuestions = new RegExp(countdownQuestion);
  const asksForDetail = /[?？]|请问|想知道|告诉我|报一下|查一下|帮我查/;
  const detailBefore = new RegExp("^(?:" + countdownQuestion + "(?:才|就)?(?:到|是|会)?|(?:" + dateQuestion + ")(?:才|就)?(?:是|在|到|要|会)?)");
  const detailAfter = new RegExp("(?:" + countdownQuestion + "(?:才|就)?(?:到期|截止|结束|开始|到|过期)?|" +
    "(?:是(?:在)?|在)?(?:" + dateQuestion + ")(?:到期|截止|结束|开始|过期)?|" +
    "(?:的?(?:具体)?(?:日期|日子|时间|时刻))?是?多少|(?:离现在|过去了?|已经)多久)$");
  function localNamedQuery(input, base, groups){
    if(input.length > 300 || filterView(input) || filterRequest.test(norm(input))) return null;
    const {rest,message} = queryGroup(input,groups);
    if(message || nonDetailQuestion.test(rest) || countQuestion.test(rest)) return null;
    const original = rest.replace(/[？?。！!]+$/g,"").replace(/[呢啊呀]$/,"")
      .replace(/^(?:请问|请|帮我查(?:一下)?|替我查(?:一下)?|麻烦你?|我想知道|告诉我|查一下)+/,"")
      .replace(/^(?:(?:在|从)?(?:归档(?:区|里面|里边|里|中|内|的)|已归档)|(?:含|包括)(?:已)?归档)[:：,，]?/,"");
    if(/^(?:把|如果|假如|要是|新建|新增|添加|记录|安排|修改|删除|取消|将|改[到成期]|归档|置顶)/.test(original)) return null;
    const question = detailAfter.exec(original) || detailBefore.exec(original);
    if(!question) return null;
    const phrase = original.slice(0,question.index) + original.slice(question.index + question[0].length);
    const subject = phrase.replace(/^(?:距(?:离)?|离)?(?:我(?:的)?(?=上次|上回|最近一次|上一回|上一趟))?(?:上次|上回|最近一次|上一回|上一趟)?/,"")
      .replace(/^的|的$/g,"");
    const term = birthdayOwner(subject) ? subject : subject.replace(/^我的/,"");
    if(term.length < 2 || term.length > 50 || !/^[\p{L}\p{N}_.·+’' -]+$/u.test(term) ||
       /和|与|以及|或者|红包|多少钱|发多少|^(?:这|那|刚才|上(?:一)?)(?:张|条|次|个|轮)|^(?:我|你|他|她|日程|时间|日期|安排|卡片|[几多]少)$/.test(term) ||
       timeExpressions(term).length) return null;
    // A bare “是多少” can ask about many things. A date word or birthday supplies the missing type.
    if(/^是?多少$/.test(question[0]) && !/生日$/.test(term)) return null;
    const plan = query({query:{terms:[term]}},input,base,groups);
    return plan?.answer ? {intent:"query",plan} : null;
  }
  function namedQuestion(input, terms){
    if(!terms.length || nonDetailQuestion.test(input) || countQuestion.test(input)) return "";
    if(/(?:上次|上回|最近一次|上一回|上一趟)/.test(input) &&
       /什么时候|啥时候|何时|几时|哪(?:一)?[天日]|几月几|几号|多久|多少天|几天|周几|星期几/.test(input)) return "latest";
    if(countdownQuestions.test(input)) return "remaining";
    if(dateQuestions.test(input)) return "date";
    if(/(?:多久|过了多少天|过去了多少天|过去多久|已经多少天|已经几天)/.test(input) && !/还有|还剩|到期|截止/.test(input)) return "date";
    return "";
  }
  const changeEvidence = {
    delete: /删(?:除|掉|了|去)|移除|抹掉/,
    archive: /归档|收进档案/,
    restore: /取消归档|移出归档|从归档.*(?:移回|恢复)|移回主页|还原到主页|恢复到主页|解除归档/,
    pin: /置顶|放到最上面|移到最上面|放到顶部/,
    unpin: /取消置顶|解除置顶|去掉置顶|撤下置顶/,
    date: /改|调|推迟|延后|提前|挪|移到|换/,
    time: /时刻|时间|几点|改到|调到|设为|设成/,
    title: /改|重命名|换名|更名|叫作|叫做/,
    group: /分组|组|归类/,
    note: /备注|附注/,
    color: /色/
  };
  function change(operation, source){
    const action = operation?.action;
    if(!Object.hasOwn(changeEvidence,action)) return null;
    const terms = Array.isArray(operation.terms) ? operation.terms : [];
    const target = clean(operation.targetText,120);
    const value = clean(operation.value,500);
    if(terms.length > 8 || terms.some(term=>typeof term !== "string" || !term.trim() || !source.includes(term) || term.length > 50) ||
       target && (!source.includes(target) || terms.some(term=>!target.includes(term))) ||
       value && !source.includes(value)) return null;
    // Read the command outside the quoted replacement, which can itself contain action words.
    const command = value ? source.slice(0,source.lastIndexOf(value)) + source.slice(source.lastIndexOf(value)+value.length) : source;
    if(!changeEvidence[action].test(command) && !(action === "color" && /换成|改成|设成|设为|换个|改个/.test(command) && /色$/.test(value))) return null;
    if(/(?:别|不要|不用|无需|请勿|不必|不想|先不|能不能不|可以不|如果|假如|要是|之前|撤销删除|撤回删除)/.test(command)) return null;
    const ordinal=action==="date"&&/^(?:第([零一二两三四五六七八九十0-9]+)|最后一|倒数第([零一二两三四五六七八九十0-9]+))[张条项](?:日程|卡片)?$/.exec(norm(target));
    const position=ordinal&&(ordinal[1]?integer(ordinal[1]):-integer(ordinal[2]||"一"));
    if(ordinal&&!position)return null;
    if(/(?:怎么|如何|会不会|能否恢复).*(?:删除|删掉|归档|置顶)|(?:删除|删掉|归档|置顶).*(?:会怎样|了怎么办|过吗|了吗)|全部|一并|全都|批量|所有|好几(?:个|张)|[两三四五六七八九十\d]+(?:张|条)/.test(ordinal?command.replace(target,""):command)) return null;
    const noteOnly = action === "note" && /(?:删除|删掉|清除|清空|去掉|移除).{0,2}(?:备注|附注)|(?:备注|附注).{0,2}(?:删除|删掉|清除|清空|去掉|移除)/.test(command);
    const removing = changeEvidence.delete.test(command) && !noteOnly;
    if(removing !== (action === "delete") || changeEvidence.restore.test(command) !== (action === "restore") ||
       changeEvidence.unpin.test(command) !== (action === "unpin")) return null;
    if(/(?:同时|顺便|然后|并且|再把|(?:并|再)(?:改|删|归档|置顶))/.test(command)) return null;
    const names = [...new Set(terms)].filter(term=>!/^(?:我的?|那|这|刚才|上一|一|个|张|条|日程|卡片|事项|事件|会员|订阅|分组|档案|一下)+$/.test(norm(term)));
    const demonstrative = /(?:这|那|刚才的?|上一)(?:个|张|条|一张|一条)(?:卡片|日程|事项|事件)?|(?:刚才|上一张)(?:那张|那条|的卡片|的日程)/;
    const pronoun = target ? demonstrative.test(target) : demonstrative.test(command);
    const implicitDate = !target && action === "date" && /^(?:请|帮我|把它|给我)?(?:改|调|挪|移|换)(?:到|成|为|至)[吧呢吗啊？?。！!]*$/.test(norm(command));
    const reference=!!position||(!names.length&&(pronoun||implicitDate));
    if(!names.length && !reference) return null;
    if(target && names.length){
      // Keep qualifiers, owners and versions intact. Strip only trailing demonstratives.
      const subject = norm(target).replace(/^(?:我的|我这张|我那张)/,"")
        .replace(/(?:的)?(?:日程卡片|卡片|日程|事项|事件)$/,"")
        .replace(/(?:的)?[这那]一?[张条个]$/,"");
      if(!subject) return null;
      names.splice(0,names.length,subject);
    }
    if(["date","time","title","group","note","color"].includes(action) && !value &&
       !(action === "group" && /不分组|移出(?:这个|该|原)?分组|取消分组/.test(command)) &&
       !(action === "time" && /清空|清除|取消|去掉/.test(command)) &&
       !(action === "note" && /清空|清除|删掉|删除|去掉|移除/.test(command))) return null;
    return {action, names, reference, ...(position?{position}:{}), value, archived:/已归档|归档区|归档的/.test(command)};
  }
  function intent(data, input){
    const requested = data?.intent;
    const command = norm(input).replace(/^(?:请|帮我|麻烦|给我|我想|能否|可以)+/, "");
    if(/^(?:删除|删掉|修改|更改|编辑|取消|归档)/.test(command) && !archiveLocationStart.test(command)) return "";
    if(/^(?:筛选|过滤|只看|仅看|仅显示|只显示)/.test(command)){
      return requested === "filter" || requested === "query" ? "filter" : "";
    }
    if(/^(?:创建|新建|新增|添加|记下|记录|建一条|安排)/.test(command)){
      return requested === "create" ? "create" : "";
    }
    if(/^(?:查|找|看|列出|显示|有没有|有哪些)|(?:有哪些|有什么|有没有)(?:日程|安排|事项)?[？?。]*$/.test(command)){
      return requested === "query" || requested === "filter" ? "query" : "";
    }
    return requested === "create" || requested === "query" || requested === "filter" ? requested : "";
  }
  const birthdayOwners = [
    ["self", "我自己|我|本人|自己"],
    ["mother-in-law", "丈母娘|岳母"],
    ["mother", "妈妈|母亲|老妈|妈"],
    ["father-in-law", "老丈人|岳父"],
    ["father", "爸爸|父亲|老爸|爸"],
    ["husbands-mother", "婆婆"],
    ["husbands-father", "公公"],
    ["maternal-grandmother", "外婆|姥姥"],
    ["maternal-grandfather", "外公|姥爷"],
    ["grandmother", "奶奶"],
    ["grandfather", "爷爷"]
  ];
  function birthdayOwner(value){
    const text = norm(value || "");
    if(!text.includes("生日")) return "";
    const roles = birthdayOwners.filter(([role, names]) => {
      const prefix = role === "self" ? "" : "(?:我的?)?";
      const suffix = "(?:的)?";
      return new RegExp("(?:^|[，。？！、；：,?!:；和与]|请问|想知道|帮我查(?:一下)?|帮我看(?:一下)?|告诉我|归档(?:区|里面|里边|里|中|内|的)|几天(?:到|是)?|什么时候(?:到|是)?|距离|距|离|到|是|查(?:一下)?|看(?:一下)?)" +
        prefix + "(?:" + names + ")" + suffix + "(?:(?:农历|阴历|公历|阳历)(?:的)?)?生日").test(text);
    });
    return roles.length === 1 ? roles[0][0] : "";
  }
  function birthdayReference(value){
    const owner = birthdayOwner(value);
    const calendar = /农历|阴历/.test(value) ? "lunar" : /公历|阳历/.test(value) ? "solar" : "";
    return owner ? {owner,calendar} : null;
  }
  function matchesBirthday(event, reference){
    if(birthdayOwner(event.title) !== reference.owner) return false;
    if(reference.calendar === "lunar") return /农历|阴历/.test(event.title);
    return reference.calendar !== "solar" || !/农历|阴历/.test(event.title);
  }
  function namedMatches(events, input, terms, matches){
    const birthday = birthdayReference(input);
    if(birthday) return events.filter(ev => matchesBirthday(ev,birthday));
    const list = events.filter(ev => matches(ev, terms));
    const subject = norm(terms.join("")).replace(/的/g, "");
    if(!subject || subject === "生日") return list;
    const exact = list.filter(ev => {
      const title = norm(ev.title).replace(/的/g, "");
      return title === subject || title === "我" + subject;
    });
    return exact.length ? exact : list;
  }
  const candidateTitleLimit = 120;
  const candidateLimit = 32;
  const titleKey = word => norm(word).replace(/[\p{P}\p{Z}\p{S}]/gu,"");
  const nameNumbers = text => (text.match(/[0-9零〇一二两三四五六七八九十百千]+/g) || [])
    .map(value=>Number.isFinite(integer(value)) ? String(integer(value)) : value);
  const titlePairs = text => Array.from(text.matchAll(/(?=(\p{Script=Han}{2}))/gu), match=>match[1]);
  function agreesWithNameNumbers(title, required){
    const digits = nameNumbers(title);
    return !digits.length || required.every(number=>digits.includes(number));
  }
  // Read-only retrieval. Reformulations can suggest a real title, never create a fact or authorize a change.
  function readNameCandidates(events,input,terms,alternatives){
    if(birthdayOwner(input)) return [];
    const names = (Array.isArray(alternatives) ? alternatives : []).slice(0,8)
      .filter(word=>typeof word === "string" && word.length <= 80).map(titleKey).filter(word=>word.length >= 2);
    const phrases = terms.map(titleKey).filter(Boolean);
    const required = phrases.flatMap(nameNumbers);
    function overlaps(title,phrase){
      if(phrase.length >= 2 && title.includes(phrase)) return true;
      // Use adjacent Han characters, so a verb or a particle need not occur in the title.
      const pairs = titlePairs(phrase);
      if(!pairs.length || !/^\p{Script=Han}+$/u.test(phrase)) return false;
      return pairs.filter(pair=>title.includes(pair)).length * 2 >= pairs.length;
    }
    return events.filter(event=>{
      const title = titleKey(event.title);
      return title && agreesWithNameNumbers(title,required) && (names.some(name=>title.includes(name)) ||
        phrases.length && phrases.every(phrase=>overlaps(title,phrase)));
    });
  }
  function selectNameCandidates(events,source,terms,alternatives){
    const lexical = new Set(readNameCandidates(events,source,terms,alternatives));
    const clues = [...new Set(terms.flatMap(term=>titlePairs(titleKey(term))))];
    const required = terms.flatMap(term=>nameNumbers(titleKey(term)));
    const titles = new Map();
    const recent = events.slice().sort((a,b)=>(b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    for(const event of recent){
      const title = clean(event.title,candidateTitleLimit);
      const key = titleKey(title);
      if(!key || !agreesWithNameNumbers(key,required)) continue;
      let entry = titles.get(norm(title));
      if(!entry){
        entry = {title,group:event.group || "",score:clues.filter(clue=>key.includes(clue)).length,events:[]};
        titles.set(norm(title),entry);
      }
      entry.events.push(event);
      if(lexical.has(event)) entry.score = clues.length + 1;
    }
    const entries = [...titles.values()];
    if(entries.length <= candidateLimit) return entries;
    const picked = new Set(entries.filter(item=>item.score).sort((a,b)=>b.score-a.score).slice(0,candidateLimit / 2));
    const groups = new Map();
    for(const entry of entries){
      if(picked.has(entry)) continue;
      if(!groups.has(entry.group)) groups.set(entry.group,[]);
      groups.get(entry.group).push(entry);
    }
    // Reserve room across groups for synonyms with no shared characters.
    for(let row=0;picked.size < candidateLimit;row++){
      for(const group of groups.values()){
        if(group[row]) picked.add(group[row]);
        if(picked.size === candidateLimit) break;
      }
    }
    return [...picked];
  }
  function candidateMatchNumbers(matches,count){
    return Array.isArray(matches) ? [...new Set(matches.filter(number=>Number.isInteger(number) &&
      number >= 1 && number <= count))] : null;
  }
  async function streamAnswer(body, onText){
    if(!body) throw new Error("没有收到回复。");
    const reader = body.getReader(), decoder = new TextDecoder();
    let pending = "", data = [], text = "", stopped = false;
    try{
      for(;;){
        const chunk = await reader.read();
        if(chunk.done) throw new Error("回复中断了。");
        pending += decoder.decode(chunk.value, {stream:true});
        if(pending.length > 65536) throw new Error("回复格式无效。");
        let end;
        while((end = pending.indexOf("\n")) >= 0){
          const line = pending.slice(0, end).replace(/\r$/, "");
          pending = pending.slice(end + 1);
          if(line.startsWith("data:")){
            data.push(line.slice(5).trimStart());
            if(data.length > 32) throw new Error("回复格式无效。");
          }else if(!line && data.length){
            const encoded = data.join("\n");
            data = [];
            if(encoded === "[DONE]"){
              if(!stopped || !text.trim()) throw new Error("没有收到完整回复。");
              return text;
            }
            const packet = JSON.parse(encoded);
            if(packet.error) throw new Error("DeepSeek 回复中断。");
            const choice = packet.choices?.[0];
            if(choice?.finish_reason === "stop") stopped = true;
            const delta = choice?.delta?.content;
            if(typeof delta === "string" && delta){
              text += delta;
              if(text.length > 4000) throw new Error("回复太长。");
              onText(text);
            }
          }
        }
      }
    }finally{
      await reader.cancel().catch(()=>{});
      reader.releaseLock();
    }
  }
  return {unquote,presentationRequest,subscriptionKind,integer, selection, queryGroup, timeExpressions, queryWindow, querySummary, birthdayReference, explicitExclusions:input=>keywordExclusions(norm(input)).terms, date, time, range, strictDate, localDeadline, localStatement, drafts, reconcileDraft, query, localQuery, localNamedQuery, followQuery, refineQuery, keywordFollow, hasQueryReference, scopeQuery, withScope, filterView, isSubscription, subscriptionPlan, commandRoute, operationKinds, InterpretationError, repairReasons, norm, intent, change, birthdayOwner, matchesBirthday, namedMatches, readNameCandidates, selectNameCandidates, candidateLimit, candidateTitleLimit, candidateMatchNumbers, streamAnswer};
});
