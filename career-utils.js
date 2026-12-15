import {isDate} from './catalog-utils.js';
export const careerStatuses=['지원 검토','조건 확인','예외 문의','원문 재확인','재공고 감시','지정 대기'];
export const careerEventTypes=['추가','변경','정정','마감','재확인','확인 필요'];
export function safeLink(value, allowHttp=false) {
  try {
    const url=new URL(value);
    return typeof value==='string' && !url.username && !url.password &&
      (url.protocol==='https:' || (allowHttp && url.protocol==='http:'));
  } catch {return false;}
}
export function validateCareers(data) {
  const fail=key=>{throw new Error('Invalid careers: '+key);};
  if(!data||!isDate(data.lastResearchDate)||!Number.isFinite(Date.parse(data.updatedAt)))fail('research dates');
  if(!Array.isArray(data.companies)||!data.companies.length||data.companies.length>3000)fail('companies');
  if(!Array.isArray(data.events)||!Array.isArray(data.runs))fail('history');
  const ids=new Set();
  for(const c of data.companies){
    if(!c||!/^[a-z0-9][a-z0-9_-]{0,99}$/.test(c.id)||ids.has(c.id))fail('company id');
    ids.add(c.id);
    for(const k of ['name','region','role','stack','status','eligibility','military','deadline','note'])if(typeof c[k]!=='string')fail(k);
    if(!c.name||!isDate(c.checked)||c.checked>data.lastResearchDate||!careerStatuses.includes(c.status)||typeof c.candidate!=='boolean')fail('company conditions');
    for (const key of ['salary','salaryReference','funding']) {
      const fact = c.profile?.[key];
      if (fact === undefined) continue;
      if (!fact || typeof fact.label !== 'string' || !fact.label.trim() || !safeLink(fact.source) ||
          !isDate(fact.asOf) || fact.asOf > data.lastResearchDate) fail(key);
      if (key === 'funding' && (typeof fact.stage !== 'string' || !fact.stage.trim())) fail('funding stage');
    }
    if (c.profile?.salaryChecked !== undefined &&
        (!isDate(c.profile.salaryChecked) || c.profile.salaryChecked > data.lastResearchDate)) fail('salary check date');
    const estimate=c.profile?.salaryEstimate;
    if (estimate!==undefined) {
      if (!estimate || !Number.isSafeInteger(estimate.low) || !Number.isSafeInteger(estimate.high) ||
          estimate.low<=0 || estimate.high<estimate.low) fail('salary estimate range');
      if (![estimate.scope,estimate.confidence,estimate.basis].every(text=>typeof text==='string' && text.trim()) ||
          !isDate(estimate.checkedAt) || estimate.checkedAt>data.lastResearchDate) fail('salary estimate context');
      if (!Array.isArray(estimate.sourceUrls) || !estimate.sourceUrls.length ||
          !estimate.sourceUrls.every(url=>safeLink(url))) fail('salary estimate sources');
    }
    if(c.deadlineSort!==undefined){
      const s=c.deadlineSort;
      if(!s||typeof s.source!=='string'||!Array.isArray(s.dates)||!s.dates.length||!s.dates.every(isDate)||new Set(s.dates).size!==s.dates.length)fail('deadline sort dates');
    }
    if(!Array.isArray(c.links)||c.links.some(x=>typeof x.label!=='string'||!safeLink(x.url)))fail('company links');
  }
  if(data.registry){
    const registry=data.registry;
    if(!isDate(registry.asOf)||!safeLink(registry.sourceUrl)||typeof registry.scope!=='string'||!Array.isArray(registry.companies))fail('registry');
    for(const site of registry.companies){
      if(!site||!site.name||typeof site.name!=='string'||typeof site.address!=='string'||typeof site.sector!=='string'||
         typeof site.supplementaryAvailable!=='boolean'||typeof site.mmaPosting!=='boolean')fail('registry site');
      if(site.careersUrl&&!safeLink(site.careersUrl,true))fail('registry careers link');
      if(site.registryUrl&&!safeLink(site.registryUrl))fail('registry source link');
      if(site.companyId&&!ids.has(site.companyId))fail('registry company link');
    }
  }
  const events=new Set();
  for(const e of data.events){
    if(!e||typeof e.id!=='string'||!e.id||events.has(e.id)||!ids.has(e.companyId))fail('event id or company');
    events.add(e.id);
    if(!isDate(e.date)||e.date>data.lastResearchDate||!careerEventTypes.includes(e.type))fail('event date or type');
    for(const k of ['title','before','after','action','url','sourceLabel'])if(typeof e[k]!=='string')fail('event '+k);
    if(e.url&&!safeLink(e.url))fail('event url');
  }
  const runs=new Set();
  for(const r of data.runs){
    if(!r||typeof r.id!=='string'||!r.id||runs.has(r.id)||!isDate(r.date)||r.date>data.lastResearchDate||typeof r.summary!=='string'||typeof r.coverage!=='string')fail('run');
    runs.add(r.id);
    if(r.sources?.some(x=>!safeLink(x.url)))fail('run sources');
  }
  if(!data.runs.some(r=>r.date===data.lastResearchDate))fail('latest run missing');
  if(data.automation){
    const a=data.automation;
    const validWeek = a.weekdays === undefined ? a.intervalDays === 7 :
      Array.isArray(a.weekdays) && a.weekdays.length > 0 &&
      a.weekdays.every(day => Number.isInteger(day) && day >= 1 && day <= 7) &&
      new Set(a.weekdays).size === a.weekdays.length;
    if(typeof a.enabled!=='boolean'||!validWeek||a.timeZone!=='Asia/Seoul'||!Number.isFinite(Date.parse(a.anchorAt)))fail('automation');
  }
  if(JSON.stringify(data).includes('\ufffd'))fail('encoding');
  return data;
}
export const regionGroups = {
  '부산권': ['부산', '김해', '양산', '창원', '울산'],
  '대구권': ['대구', '경산', '영천', '칠곡', '구미', '청도'],
};
export const careerToday=(now=Date.now())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(now);
export function careerScheduleStatus(automation, updatedAt, now=Date.now()) {
  if (!automation?.enabled) return {next:null, overdue:false, daysLabel:''};
  const dayMs = 86400000, weekMs = 7 * dayMs;
  const anchor = Date.parse(automation.anchorAt);
  const anchorDay = new Date(careerToday(anchor) + 'T00:00:00Z').getUTCDay() || 7;
  const days = [...(automation.weekdays ?? [anchorDay])].sort((a,b) => a-b);
  const names = ['월','화','수','목','금','토','일'];
  const daysLabel = days.map(day => names[day-1]).join('·') + '요일';
  let next = Infinity, due = -Infinity;
  for (const day of days) {
    const first = anchor + ((day - anchorDay + 7) % 7) * dayMs;
    if (now < first) {
      next = Math.min(next, first);
      continue;
    }
    const latest = first + Math.floor((now - first) / weekMs) * weekMs;
    due = Math.max(due, latest);
    next = Math.min(next, now === anchor && latest === anchor ? anchor : latest + weekMs);
  }
  return {next:new Date(next), overdue:now - due > dayMs && Date.parse(updatedAt) < due, daysLabel};
}
const fullDate=String.raw`\b\d{4}[-./]\d{1,2}[-./]\d{1,2}(?!\d)`;
const shortDate=String.raw`(?:\d{4}[-./])?\d{1,2}[-./]\d{1,2}(?!\d)`;
const time=String.raw`(?:\s+\d{1,2}:\d{2})?`;
const dateValue=(year,month,day)=>{
  const value=[year,month,day].map((part,i)=>String(Number(part)).padStart(i===0?4:2,'0')).join('-');
  return isDate(value)?value:null;
};
function parseAbsoluteDate(text){
  const parts=text.split(/[-./]/);
  return parts.length===3?dateValue(...parts):null;
}
function rangeEnd(start,end){
  const parts=end.split(/[-./]/);
  if(parts.length===3){
    const date=parseAbsoluteDate(end);
    return date&&date>=start?date:null;
  }
  const [year]=start.split('-');
  const sameYear=dateValue(year,...parts);
  if(!sameYear)return null;
  return sameYear<start?dateValue(Number(year)+1,...parts):sameYear;
}
// Older research records store narrative deadline descriptions rather than
// machine-readable dates. Read only explicit application dates and ranges.
// Never treat a publication/check date or a designation/entry date as a deadline.
export function parseCareerDeadlines(value){
  const text=value.replace(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/g,'$1-$2-$3');
  const dates=new Set();
  const add=date=>{if(date)dates.add(date);};
  const range=new RegExp(`(${fullDate})${time}(?:\\s*(?:등록|게시|접수\\s*시작|시작))?\\s*[~∼～〜]\\s*(${shortDate})`,'g');
  const prefixed=new RegExp(`(?:마감(?:일|기한)?|접수\\s*종료일)\\s*(?:은|는|이|가|:)?\\s*(${fullDate})`,'g');
  const suffixed=new RegExp(`(${fullDate})${time}\\s*(?:마감|(?:지원|접수)\\s*(?:마감|종료\\s*예정)|까지\\s*(?:지원|접수)|(?:로|까지)\\s*(?:연장|변경|단축))`,'g');
  // An exact date (optionally with a time) immediately following a posting
  // number is a common abbreviated deadline notation in the older records.
  const posting=new RegExp(`\\b\\d{5,10}\\s*(?:은|는|:)\\s*(${fullDate})${time}(?=\\s*(?:,|$))`,'g');
  for(let clause of text.split(/(?:[。;\n]|\.(?:\s+|$)|\s+\/\s+)/)){
    clause=clause.trim();
    const changed=clause.split(/이었으나|였으나|이었지만|였지만|에서|→/);
    if(changed.length>1&&/(?:연장|변경|단축)/.test(changed.at(-1)))clause=changed.at(-1).trim();
    if(/^(?:기존|이전|과거|구\s)/.test(clause))continue;
    if(/(?:이전|과거)\s*(?:확인|기록|경로|마감)|기한\s*경과|연장\s*미확인|마감(?:된|되었습니다|되었|됐|\s*표시|\s*기록|\s*유지|으로\s*확인)|종료\s*(?:문구|확인|기록|됨|되었)|조기\s*(?:마감|종료)(?!\s*가능)|미검증|최종\s*(?:지정|선정)|입사(?:일|\s*예정)/.test(clause))continue;
    for(const match of clause.matchAll(range)){
      const start=parseAbsoluteDate(match[1]);
      if(start)add(rangeEnd(start,match[2]));
    }
    for(const pattern of [prefixed,suffixed,posting]){
      for(const match of clause.matchAll(pattern))add(parseAbsoluteDate(match[1]));
    }
  }
  return [...dates].sort();
}
export function nextCareerDeadline(company,today=careerToday()) {
  if(company.status==='재공고 감시')return null;
  // Prefer precise normalized dates when provided, but fall back to the
  // current public description for legacy records or unmatched metadata.
  const s=company.deadlineSort;
  const dates=s?.source===company.deadline&&Array.isArray(s.dates)?s.dates:parseCareerDeadlines(company.deadline);
  const profile=company.profile;
  const verified=profile?.hiring==='dated'&&safeLink(profile.hiringUrl)&&isDate(profile.hiringChecked)&&
    profile.hiringChecked<=today&&isDate(profile.hiringUntil)?[profile.hiringUntil]:[];
  return [...dates,...verified].filter(d=>isDate(d)&&d>=today).sort()[0]??null;
}
export const businessLabels = {product:'Product-driven', si:'SI/SM', unknown:'사업 유형 확인 중'};
export const segmentLabels = {bigtech:'빅테크', startup:'스타트업', other:'그 외', unknown:'기업 분류 확인 중'};
export const hiringLabels = {
  rolling:'상시채용', 'until-filled':'채용 시 마감', dated:'기간 모집', open:'접수 확인',
  pool:'인재풀', closed:'모집 종료', expired:'기한 경과', unverified:'접수 미확인'
};

export function hiringStatus(company, today=careerToday()) {
  const profile = company.profile;
  if (company.status === '재공고 감시' && !['closed','pool'].includes(profile?.hiring)) return 'unverified';
  if (!profile || !Object.hasOwn(hiringLabels, profile.hiring) ||
      !safeLink(profile.hiringUrl) || !isDate(profile.hiringChecked) || profile.hiringChecked > today) return 'unverified';
  if (profile.hiring !== 'dated') return profile.hiring;
  if (isDate(profile.hiringUntil)) return profile.hiringUntil < today ? 'expired' : 'dated';
  if (nextCareerDeadline(company,today)) return 'dated';
  return nextCareerDeadline(company,'0001-01-01') ? 'expired' : 'unverified';
}

export function isOpenBackend(company,today=careerToday()) {
  return company.profile?.roleType === 'backend' &&
    ['rolling','until-filled','dated','open'].includes(hiringStatus(company,today));
}

function category(labels,value) {
  return Object.hasOwn(labels,value) ? value : 'unknown';
}

// Unclassified investments cannot be placed on the lettered series scale.
const fundingOrder = ['pre-IPO','H','G','F','E','D','pre-D','C','pre-C','B','pre-B','A','pre-A','seed'];
function fundingRank(company) {
  const index = fundingOrder.indexOf(company.profile?.funding?.stage);
  return index < 0 ? fundingOrder.length : index;
}

export function groupCareerCompanies(companies,today=careerToday(),sort='priority') {
  const sections=[{backend:true,companies:[]},{backend:false,companies:[]}];
  for(const company of companies) sections[isOpenBackend(company,today)?0:1].companies.push(company);
  return sections.filter(section=>section.companies.length).map(section=>({
    backend:section.backend,
    count:section.companies.length,
    businesses:Object.keys(businessLabels).map(business=>{
      const rows=section.companies.filter(c=>category(businessLabels,c.profile?.business)===business);
      const segments=Object.keys(segmentLabels).map(segment=>{
        const companies=rows.filter(c=>category(segmentLabels,c.profile?.segment)===segment);
        if (segment==='startup' && sort==='priority') {
          companies.sort((a,b)=>fundingRank(a)-fundingRank(b));
        }
        return {segment,companies};
      }).filter(group=>group.companies.length);
      return {business,count:rows.length,segments};
    }).filter(group=>group.count)
  }));
}

export function selectCompanies(data,{view='all',query='',status='',region='',stack='',business='',segment='',hiring='',sort='priority',saved=new Set(),today=careerToday()}={}) {
  const q=query.trim().toLocaleLowerCase();
  const companies=data.companies.filter(c=>
    (view!=='candidates'||c.candidate)&&(view!=='saved'||saved.has(c.id))&&
    (!business||category(businessLabels,c.profile?.business)===business)&&
    (!segment||category(segmentLabels,c.profile?.segment)===segment)&&(!hiring||hiringStatus(c,today)===hiring)&&
    (!status||c.status===status)&&(!region||(regionGroups[region]||[region]).some(city=>c.region.includes(city)))&&
    (!stack||(stack==='java'?/java|spring|kotlin/i.test(c.stack):stack==='node'?/node|nest|typescript|express/i.test(c.stack):/C\+\+|C#|C\/C|게임|보안|OS|Python|QA|SE\b/i.test(c.stack+' '+c.role)))&&
    (!q||[c.name,c.region,c.role,c.stack,c.eligibility,c.military,c.note].join(' ').toLocaleLowerCase().includes(q))
  );
  const byName=(a,b)=>a.name.localeCompare(b.name,'ko');
  const byChecked=(a,b)=>b.checked.localeCompare(a.checked)||byName(a,b);
  const byPriority=(a,b)=>careerStatuses.indexOf(a.status)-careerStatuses.indexOf(b.status)||byChecked(a,b);
  if(sort==='deadline'){
    // Compare upcoming dates only; do not guess from publication dates,
    // old platform deadlines, or unverified search results in the text.
    const dates=new Map(companies.map(c=>[c.id,nextCareerDeadline(c,today)]));
    return companies.sort((a,b)=>{
      const x=dates.get(a.id),y=dates.get(b.id);
      if(x&&y)return x.localeCompare(y)||byPriority(a,b);
      return x?-1:y?1:byPriority(a,b);
    });
  }
  return companies.sort(sort==='name'?byName:sort==='checked'?byChecked:byPriority);
}
// Tolerate known feed variations at read time only. Publishing checks stay strict.
const eventAliases = new Map([
  ['새 공고','추가'], ['재공고','추가'], ['마감 변경','변경'], ['모집 확인','재확인']
]);
function readCareerFeed(data) {
  if (!Array.isArray(data?.companies) || !Array.isArray(data.events)) return validateCareers(data);
  const companies = data.companies.map(company => {
    if (!Array.isArray(company?.links)) return company;
    const links = company.links.filter(link => !/^http:\/\//i.test(link?.url));
    return links.length === company.links.length ? company : {...company,links};
  });
  const events = data.events.map(event => eventAliases.has(event?.type)
    ? {...event,type:eventAliases.get(event.type)} : event);
  return validateCareers({...data,companies,events});
}
export async function loadCareers({fetcher=fetch,now=Date.now()}={}) {
  const paths=['https://raw.githubusercontent.com/mixxuk/it-opportunity-board/main/careers.json?t='+Math.floor(now/60000),'./careers.json'];
  let error;
  for(let i=0;i<paths.length;i++){
    try{
      const response=await fetcher(paths[i],{cache:'no-store',signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw Error('HTTP '+response.status);
      return {data:readCareerFeed(await response.json()),fallback:i>0};
    }catch(e){error=e;}
  }
  throw error;
}

