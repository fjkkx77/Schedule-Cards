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
  function range(text, base){
    const s = norm(text);
    let m = /^(上上|下下|本|这|上|下)(?:周|星期|礼拜)$/.exec(s);
    if(m){
      const offsets = {"上上":-2, "上":-1, "本":0, "这":0, "下":1, "下下":2};
      const start = shift(monday(base), offsets[m[1]] * 7);
      return [start, shift(start, 6)];
    }
    m = /^(上个?|下个?|本|这(?:个)?)月$/.exec(s);
    if(m) return monthRange(base, m[1].startsWith("下") ? 1 : m[1].startsWith("上") ? -1 : 0);
    m = new RegExp("^(未来|接下来|往后|过去|最近|近)?(" + part + ")(天|日|周)(之?内)?$").exec(s);
    if(m && (m[1] || m[4])){
      const n = integer(m[2]) * (m[3] === "周" ? 7 : 1);
      if(!Number.isInteger(n) || n > 3650) return null;
      return /过去|最近|近/.test(m[1] || "") ? [shift(base, -n), base] : [base, shift(base, n)];
    }
    m = /^(.+?)(?:至|到|[~～—])(.+)$/.exec(s);
    if(m){
      const start = date(m[1], base);
      let end = date(m[2], base);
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
  function drafts(data, input, base, groups, history = []){
    if(!Array.isArray(data?.events)) return [];
    return data.events.slice(0, 16).flatMap(item => {
      if(!item || typeof item !== "object") return [];
      const source = clean(item.source, 800);
      if(!quoted(input, source)) return [];
      const title = draftTitle(item, source);
      if(!title) return [];
      const dateText = draftDateEvidence(source, clean(item.dateText, 50));
      const timeText = timeEvidence(source, clean(item.timeText, 45));
      const modeText = clean(item.modeText, 60);
      const mode = quoted(source, modeText) && /正数|累计|开始|起算/.test(modeText) ? "up"
        : quoted(source, modeText) && /自动/.test(modeText) ? "auto" : "down";
      const subscription = subscriptionEvent(source, item);
      const grouping = draftGroup(item, source, title, groups, history, subscription);
      const excl = excludeDueDay(item, source, mode, subscription);
      const supportedDate = dateText && !/农历|阴历/.test(source);
      let value = supportedDate ? date(dateText, base, mode) : "";
      const inferred = !value && supportedDate ? interpretedDate(item.offset, source, dateText, base) : "";
      if(inferred) value = inferred;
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
      return [{source, title, date:value, time:clock, ...grouping, mode, warnings, excl, fromDays,
        note:quoted(source, note) ? note : "", color, pinned}];
    });
  }
  function query(data, input, base, groups){
    const q = data?.query;
    if(!q || typeof q !== "object" || q.unsupported === true || /排除|除了|或者|或是|不要(?:显示|看|查|列)|不含到期当天/.test(input)) return null;
    const get = (v, max) => {
      const text = clean(v, max);
      if(text && !quoted(input, text)) throw new Error("查询条件缺少原文");
      return text;
    };
    const stateLabels = {due:"倒数到期", up:"正数", overdue:"已过期"};
    const stateEvidence = {due:/倒数|到期|截止|剩余|还剩/, up:/正数|累计|已经|开始/, overdue:/过期|逾期/};
    let durationText = get(q.durationText, 50);
    let rangeText = dateEvidence(input, get(q.rangeText, 90));
    const groupText = get(q.group, 50);
    const termList = Array.isArray(q.terms) ? q.terms.slice(0, 8) : [];
    const terms = [...new Set(termList.map(term => get(term, 35)).filter(Boolean))];
    const question = /^(?:(?:还(?:有|剩)|剩余|已过)\s*)?(?:几|多少)(?:个)?(?:天|日|周|星期)(?:到期|过期|截止)?$/;
    const durationAsked = question.test(norm(durationText));
    const rangeAsked = question.test(norm(rangeText)) || /^(?:什么时候|啥时候|何时|几时|哪(?:一)?天)$/.test(norm(rangeText));
    const detail = namedQuestion(input, terms);
    const remaining = q.answer === "remaining" || q.state === "due" && (durationAsked || rangeAsked);
    const answer = detail === "latest" ? detail : remaining ? "remaining" : detail;
    if(answer && !terms.length && !groupText) return null;
    if(answer && durationAsked) durationText = "";
    if(answer && rangeAsked) rangeText = "";
    const state = Object.hasOwn(stateLabels, q.state) ? q.state : answer === "remaining" ? "due" : "";
    if(state && !(state === "due" && answer) && !stateEvidence[state].test(input)) return null;
    if(/已过期|已经过期|逾期/.test(input) && state !== "overdue") return null;
    if(/正数|已累计/.test(input) && state !== "up") return null;
    if(/即将到期|内到期|倒数/.test(input) && state !== "due") return null;
    const scope = q.scope === "archived" || q.scope === "all" ? q.scope : "active";
    if(scope !== "active" && !/归档|所有范围|包括归档/.test(input)) return null;
    if(/含归档|包括归档|含已归档/.test(input) && scope !== "all") return null;
    if(/归档区|已归档/.test(input) && !/未归档/.test(input) && scope === "active") return null;
    const pinned = q.pinned === true;
    if(pinned !== /置顶/.test(input) || /未置顶|不置顶/.test(input)) return null;
    const dates = rangeText ? range(rangeText, base) : null;
    if(rangeText && !dates) return null;
    const weekday = /(?:周|星期|礼拜)([一二三四五六日天])/.exec(input);
    if(dates && dates[0] === dates[1] && weekday && !/周|星期|礼拜/.test(rangeText) &&
       WEEK[new Date(dates[0] + "T00:00:00Z").getUTCDay()] !== (weekday[1] === "天" ? "日" : weekday[1])) return null;
    if(!dates && /今天|明天|后天|昨天|前天|[上下本这](?:个?月|周|星期)|\d{1,2}月\d{1,2}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(input)) return null;
    if(!dates && !durationText && new RegExp(part + "(天|日|周)(之?内|以内)").test(input)) return null;
    let duration = null;
    if(durationText){
      const raw = norm(durationText);
      if(/[.负−-]/.test(raw)) return null;
      const match = new RegExp("(" + part + ")(天|日|周)").exec(raw);
      if(!match || (state !== "due" && state !== "up")) return null;
      duration = integer(match[1]) * (match[2] === "周" ? 7 : 1);
      if(!Number.isInteger(duration) || duration > 3650) return null;
    }
    if(!state && !dates && duration === null && !groupText && !terms.length && !pinned && scope === "active" &&
       !/全部(?:日程)?|所有(?:日程)?|^(?:请)?(?:查看|列出|看|显示)?(?:一下)?(?:我?的)?(?:有(?:哪些|什么))?日程[啊吗呢？?。]*$/.test(norm(input))) return null;
    const group = groupText ? groups.find(g => norm(g) === norm(groupText)) || groupText : "";
    const labels = [];
    if(scope !== "active") labels.push(scope === "archived" ? "归档区" : "含归档");
    if(state) labels.push(stateLabels[state] + (duration === null ? "" : " " + duration + " 天内"));
    if(dates) labels.push(dates[0] === dates[1] ? dates[0] : dates.join(" 至 "));
    if(group) labels.push("分组 " + group);
    if(terms.length) labels.push(terms.join("、"));
    if(pinned) labels.push("已置顶");
    return {scope, state, dates, duration, group, terms, pinned, answer, summary:labels.join(" · ") || "全部未归档日程"};
  }
  function namedQuestion(input, terms){
    if(!terms.length || /(?:哪些|哪几|分别|各自|多久一次|相隔|相差|相比|对比|间隔|下一次|下回|下次)/.test(input)) return "";
    if(/(?:上次|上回|最近一次|上一回|上一趟)/.test(input) &&
       /什么时候|啥时候|何时|几时|哪(?:一)?[天日]|几月几|几号|多久|多少天|几天|周几|星期几/.test(input)) return "latest";
    if(/(?:什么时候|啥时候|何时|几时|哪(?:一)?[天日]|几月几|几号|周几|星期几|礼拜几|几点|什么日期|具体时间)/.test(input)) return "date";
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
    if(/(?:怎么|如何|会不会|能否恢复).*(?:删除|删掉|归档|置顶)|(?:删除|删掉|归档|置顶).*(?:会怎样|了怎么办|过吗|了吗)|全部|一并|全都|批量|所有|好几(?:个|张)|[两三四五六七八九十\d]+(?:张|条)/.test(command)) return null;
    const noteOnly = action === "note" && /(?:删除|删掉|清除|清空|去掉|移除).{0,2}(?:备注|附注)|(?:备注|附注).{0,2}(?:删除|删掉|清除|清空|去掉|移除)/.test(command);
    const removing = changeEvidence.delete.test(command) && !noteOnly;
    if(removing !== (action === "delete") || changeEvidence.restore.test(command) !== (action === "restore") ||
       changeEvidence.unpin.test(command) !== (action === "unpin")) return null;
    if(/(?:同时|顺便|然后|并且|再把|(?:并|再)(?:改|删|归档|置顶))/.test(command)) return null;
    const names = [...new Set(terms)].filter(term=>!/^(?:我的?|那|这|刚才|上一|一|个|张|条|日程|卡片|事项|事件|会员|订阅|分组|档案|一下)+$/.test(norm(term)));
    const demonstrative = /(?:这|那|刚才的?|上一)(?:个|张|条|一张|一条)(?:卡片|日程|事项|事件)?|(?:刚才|上一张)(?:那张|那条|的卡片|的日程)/;
    const pronoun = target ? demonstrative.test(target) : demonstrative.test(command);
    const implicitDate = !target && action === "date" && /^(?:请|帮我|把它|给我)?(?:改|调|挪|移|换)(?:到|成|为|至)[吧呢吗啊？?。！!]*$/.test(norm(command));
    const reference = !names.length && (pronoun || implicitDate);
    if(!names.length && !reference) return null;
    if(target && names.length){
      const subject = norm(target).replace(/^(?:我的|我这张|我那张)/,"").replace(/(?:的)?(?:日程卡片|卡片|日程|事项|事件)$/,"");
      if(!subject || !norm(names.join("")).includes(subject)) names.splice(0,names.length,subject || target);
    }
    if(["date","time","title","group","note","color"].includes(action) && !value &&
       !(action === "group" && /不分组|移出(?:这个|该|原)?分组|取消分组/.test(command)) &&
       !(action === "time" && /清空|清除|取消|去掉/.test(command)) &&
       !(action === "note" && /清空|清除|删掉|删除|去掉|移除/.test(command))) return null;
    return {action, names, reference, value, archived:/已归档|归档区|归档的/.test(command)};
  }
  function intent(data, input){
    const requested = data?.intent;
    const command = norm(input).replace(/^(?:请|帮我|麻烦|给我|我想|能否|可以)+/, "");
    if(/^(?:删除|删掉|修改|更改|编辑|取消|归档)/.test(command) && !/^归档区/.test(command)) return "";
    if(/^(?:筛选|过滤|只看|仅看|仅显示|只显示)/.test(command)){
      return requested === "filter" || requested === "query" ? "filter" : "";
    }
    if(/^(?:创建|新建|新增|添加|记下|记录|建一条|安排)/.test(command)){
      return requested === "create" ? "create" : "";
    }
    if(/^(?:查|找|看|列出|显示|有没有|有哪些)|(?:有哪些|有什么|有没有)(?:日程|安排|事项)?[？?。]*$/.test(command)){
      return requested === "query" ? "query" : "";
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
      return new RegExp("(?:^|[，。？！、；：,?!:；和与]|请问|想知道|帮我查(?:一下)?|帮我看(?:一下)?|告诉我|几天(?:到|是)?|什么时候(?:到|是)?|距离|距|离|到|是|查(?:一下)?|看(?:一下)?)" +
        prefix + "(?:" + names + ")" + suffix + "生日").test(text);
    });
    return roles.length === 1 ? roles[0][0] : "";
  }
  function namedMatches(events, input, terms, matches){
    const owner = birthdayOwner(input);
    if(owner) return events.filter(ev => birthdayOwner(ev.title) === owner);
    const list = events.filter(ev => matches(ev, terms));
    const subject = norm(terms.join("")).replace(/的/g, "");
    if(!subject || subject === "生日") return list;
    const exact = list.filter(ev => {
      const title = norm(ev.title).replace(/的/g, "");
      return title === subject || title === "我" + subject;
    });
    return exact.length ? exact : list;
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
  return {date, time, range, strictDate, localDeadline, drafts, query, norm, intent, change, birthdayOwner, namedMatches, streamAnswer};
});
