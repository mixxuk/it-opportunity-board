import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateCareers,selectCompanies,careerToday,nextCareerDeadline,parseCareerDeadlines,loadCareers,safeLink,hiringStatus,groupCareerCompanies,isOpenBackend} from './career-utils.js';
import {careerScheduleStatus} from './career-utils.js';
const data=JSON.parse(readFileSync(new URL('careers.json',import.meta.url),'utf8'));
const filterFixture={companies:[{...data.companies[0],profile:undefined,id:'sample',name:'예시기업',region:'서울',stack:'Java Spring',status:'지원 검토',candidate:true},{...data.companies[0],profile:undefined,id:'watch',name:'감시기업',region:'수원',stack:'Python',status:'재공고 감시',candidate:false}]};
test('company history retains identity and rejects unsafe or orphaned data',()=>{
  assert.equal(validateCareers(data),data);
  const duplicate=structuredClone(data);duplicate.companies.push(duplicate.companies[0]);assert.throws(()=>validateCareers(duplicate));
  const orphan=structuredClone(data);orphan.events[0].companyId='missing';assert.throws(()=>validateCareers(orphan));
  const unsafe=structuredClone(data);unsafe.companies[0].links[0].url='javascript:alert(1)';assert.throws(()=>validateCareers(unsafe));
  const bad=structuredClone(data);bad.companies[0].checked='2026-02-30';assert.throws(()=>validateCareers(bad));
  assert.equal(safeLink('https://example.com'),true);assert.equal(safeLink('data:text/html,hi'),false);
});
test('candidate selection includes candidates in other statuses and respects saved filters',()=>{
  const candidate=filterFixture.companies[0];
  assert(candidate);
  assert(selectCompanies(filterFixture,{view:'candidates'}).some(c=>c.id===candidate.id));
  assert.equal(selectCompanies(filterFixture,{view:'saved',saved:new Set([candidate.id])})[0].id,candidate.id);
  assert.equal(selectCompanies(filterFixture,{view:'saved',saved:new Set()}).length,0);
});
test('search combines region, technology and status without hiding history',()=>{
  const result=selectCompanies(filterFixture,{query:'예시기업',region:'서울',stack:'java',status:'지원 검토'});
  assert.equal(result.length,1);assert.equal(result[0].id,'sample');
  assert.equal(selectCompanies(filterFixture,{query:'예시기업',region:'화성'}).length,0);
  assert(selectCompanies(filterFixture,{status:'재공고 감시'}).length>0);
});
const deadlineCompany=(id,deadline,dates,overrides={})=>({
  ...filterFixture.companies[0],id,name:id,deadline,
  deadlineSort:dates?{source:deadline,dates}:undefined,...overrides
});
test('deadline sort uses the nearest remaining application deadline, with undated and expired records last',()=>{
  const today='2026-12-03';
  const later=deadlineCompany('later','2026-11-03~2027-01-02',['2027-01-02']);
  const multiple=deadlineCompany('multiple','12-06 및 12-24 접수 마감, 별도 11-30 기한 경과',['2026-12-24','2026-11-30','2026-12-06']);
  const dueToday=deadlineCompany('today','2026-12-03 마감',['2026-12-03'],{status:'조건 확인'});
  const expired=deadlineCompany('expired','2026-11-30 마감',['2026-11-30']);
  const rolling=deadlineCompany('rolling','2026-11-30 확인: 상시채용',null);
  const undated=deadlineCompany('undated','마감일 미표시 · 최종 선정 2026년 12월 10일 예정',null);
  const closed=deadlineCompany('closed','2026-12-04 예정이나 조기 마감',['2026-12-04'],{status:'재공고 감시'});
  const stale=deadlineCompany('stale','2026-11-30로 변경',['2026-11-30'],{deadlineSort:{source:'이전 2026-12-05',dates:['2026-12-05']}});
  const companies=[later,expired,rolling,multiple,undated,dueToday,closed,stale];
  const original=structuredClone(companies);
  const list=selectCompanies({companies},{sort:'deadline',today});
  assert.deepEqual(list.slice(0,3).map(c=>c.id),['today','multiple','later']);
  assert(list.slice(3).every(c=>nextCareerDeadline(c,today)===null));
  assert.equal(nextCareerDeadline(multiple,'2026-12-07'),'2026-12-24');
  assert.equal(nextCareerDeadline(multiple,'2026-12-25'),null);
  assert.deepEqual(companies,original);
  assert.deepEqual(selectCompanies({companies},{sort:'deadline',today,view:'saved',saved:new Set(['multiple','later']),region:'서울',stack:'java'}).map(c=>c.id),['multiple','later']);
});
test('deadline date boundary follows the Korean calendar, not UTC',()=>{
  const company=deadlineCompany('sample','2026-12-03 마감',['2026-12-03']);
  const before=careerToday(Date.parse('2026-12-03T14:59:59Z'));
  const after=careerToday(Date.parse('2026-12-03T15:00:00Z'));
  assert.equal(before,'2026-12-03');
  assert.equal(after,'2026-12-04');
  assert.equal(nextCareerDeadline(company,before),'2026-12-03');
  assert.equal(nextCareerDeadline(company,after),null);
});
test('legacy narrative deadlines work without a data migration',()=>{
  const examples=[
    ['신규 공고: 2026-11-03~2027-01-02. 기존 2026-12-11 마감은 이전 확인 기록.',['2027-01-02']],
    ['원문 2026-11-19 등록~12-31(11/23 확인), 홈페이지 지원.',['2026-12-31']],
    ['공고 2026-12-29 08:00~01-05 23:59.',['2027-01-05']],
    ['공고 마감은 2026년 12월 18일. 2026-11-30 게시.',['2026-12-18']],
    ['기존 마감일 2026-12-04에서 2026-12-31로 연장.',['2026-12-31']],
    ['2026-11-01~2026-12-31이었으나 2026-11-30 마감으로 변경.',['2026-11-30']],
    ['공고 2026-10-20~12-19, 채용 시 조기 종료 가능.',['2026-12-19']],
    ['공고 12345678은 2026-12-24 23:59, 별도 공고 23456789는 2026-12-25 23:59.',['2026-12-24','2026-12-25']],
    ['2026-12-10 공식 원문 확인·상시채용. 최종 지정 2026년 12월 15일 예정. 입사일 2027-01-01. 절대 마감일 없음.',[]],
    ['2026-12-20 마감된 공고. 기존 2026-12-22 마감 유지. 검색 2026-12-30 마감 · 원문 미검증.',[]],
    ['2026-02-30 마감. 공고 2026-12-18~2026-12-10.',[]],
  ];
  for(const [text,expected] of examples)assert.deepEqual(parseCareerDeadlines(text),expected,text);
  const company=deadlineCompany('legacy','접수 마감은 2026-12-18.',null);
  assert.equal(nextCareerDeadline(company,'2026-12-03'),'2026-12-18');
  company.deadlineSort={source:'이전 설명',dates:['2026-12-04']};
  assert.equal(nextCareerDeadline(company,'2026-12-03'),'2026-12-18');
  assert.equal(nextCareerDeadline(company,'2026-12-19'),null);
});
test('optional deadline metadata is validated and stale metadata never affects ordering',()=>{
  const fixture=structuredClone(data),company=fixture.companies[0];
  delete company.profile;
  company.deadline='접수 기한 미표시';
  company.deadlineSort={source:company.deadline,dates:['2026-02-30']};
  assert.throws(()=>validateCareers(fixture),/deadline sort dates/);
  company.deadlineSort={source:company.deadline,dates:['2027-01-03','2027-01-03']};
  assert.throws(()=>validateCareers(fixture),/deadline sort dates/);
  company.deadlineSort={source:'previous deadline',dates:['2027-01-03']};
  assert.equal(validateCareers(fixture),fixture);
  assert.equal(nextCareerDeadline(company,'2026-12-03'),null);
  delete company.deadlineSort;
  assert.equal(validateCareers(fixture),fixture);
});
test('career schedule follows Seoul weekdays and retains the weekly legacy format',()=>{
  const schedule={enabled:true,weekdays:[1,3,5],timeZone:'Asia/Seoul',anchorAt:'2026-12-09T09:00:00+09:00'};
  const checked='2026-12-09T09:26:07+09:00';
  const status=(time)=>careerScheduleStatus(schedule,checked,Date.parse(time+'+09:00'));
  assert.ok(validateCareers({...data,automation:schedule}));
  for(const weekdays of [[],[1,1],[0,3],[3,8],['5']]){
    assert.throws(()=>validateCareers({...data,automation:{...schedule,weekdays}}),/automation/);
  }
  assert.equal(status('2026-12-08T12:00').next.toISOString(),'2026-12-09T00:00:00.000Z');
  assert.equal(status('2026-12-09T12:00').next.toISOString(),'2026-12-11T00:00:00.000Z');
  assert.equal(status('2026-12-11T12:00').next.toISOString(),'2026-12-14T00:00:00.000Z');
  assert.equal(status('2026-12-14T12:00').next.toISOString(),'2026-12-16T00:00:00.000Z');
  assert.equal(status('2026-12-11T12:00').daysLabel,'월·수·금요일');
  assert.equal(status('2026-12-11T12:00').overdue,false);
  assert.equal(status('2026-12-12T12:00').overdue,true);
  const legacy={enabled:true,intervalDays:7,timeZone:'Asia/Seoul',anchorAt:'2026-11-02T09:00:00+09:00'};
  assert.ok(validateCareers({...data,automation:legacy}));
  const legacyStatus=(time)=>careerScheduleStatus(legacy,'2026-11-02T09:26:07+09:00',Date.parse(time+'+09:00'));
  assert.equal(legacyStatus('2026-11-07T12:00').next.toISOString(),'2026-11-09T00:00:00.000Z');
  assert.equal(legacyStatus('2026-11-09T10:00').next.toISOString(),'2026-11-16T00:00:00.000Z');
  assert.equal(legacyStatus('2026-11-07T12:00').overdue,false);
  assert.equal(legacyStatus('2026-11-10T12:00').overdue,true);
});
test('invalid remote data falls back to validated local history and never changes research dates',async()=>{
  let calls=0;const result=await loadCareers({fetcher:async()=>({ok:true,json:async()=>++calls===1?{}:data})});
  assert.equal(result.fallback,true);assert.equal(result.data.updatedAt,data.updatedAt);assert.equal(result.data.lastResearchDate,data.lastResearchDate);
  await assert.rejects(loadCareers({fetcher:async()=>{throw Error('offline');}}));
});
test('HTTP company links and known event aliases do not block the board',async()=>{
  const fixture=structuredClone(data);
  const links=fixture.companies[0].links;
  links.push({label:'회사 홈페이지',url:'http://example.com'});
  const aliases=['새 공고','재공고','마감 변경','모집 확인'];
  aliases.forEach((type,i)=>{fixture.events[i].type=type;});
  const fetcher=async()=>({ok:true,json:async()=>fixture});
  assert.throws(()=>validateCareers(fixture),/company links/);
  const result=await loadCareers({fetcher});
  assert.equal(result.fallback,false);
  assert.equal(result.data.companies.length,data.companies.length);
  assert.deepEqual(result.data.companies[0].links,data.companies[0].links);
  assert.equal(result.data.events.length,data.events.length);
  assert.deepEqual(result.data.events.slice(0,4).map(e=>e.type),['추가','추가','변경','재확인']);
  links.pop();
  assert.throws(()=>validateCareers(fixture),/event date or type/);
  links.push({label:'unsafe',url:'javascript:alert(1)'});
  await assert.rejects(loadCareers({fetcher}),/company links/);
  links.pop();
  fixture.events[0].type='unknown';
  await assert.rejects(loadCareers({fetcher}),/event date or type/);
});
test('fresh source is loaded independently of event data',async()=>{
  const calls=[];const result=await loadCareers({now:0,fetcher:async url=>{calls.push(url);return {ok:true,json:async()=>data};}});
  assert.equal(result.fallback,false);assert.equal(calls.length,1);assert(calls[0].endsWith('/careers.json?t=0'));
});


test('only sourced, open backend roles lead the business and segment groups',()=>{
  const profile={business:'product',segment:'startup',roleType:'backend',hiring:'rolling',
    hiringChecked:'2026-12-01',hiringUrl:'https://example.com/job'};
  const row=(id,patch={})=>({...filterFixture.companies[0],id,profile:{...profile,...patch}});
  const product=row('p'),si=row('si',{business:'si',segment:'other',hiring:'until-filled'});
  const closed=row('closed',{hiring:'closed'}),mixed=row('mixed',{roleType:'mixed'});
  const expired=row('expired',{hiring:'dated',hiringUntil:'2026-12-08'});
  const due=row('due',{hiring:'dated',hiringUntil:'2026-12-09'});
  const unsourced=row('unsourced',{hiringUrl:''});
  const unknown={...row('legacy'),profile:undefined,deadline:'이전 공고 상시채용'};
  const companies=[mixed,expired,si,unknown,closed,unsourced,product,due];
  const today='2026-12-09';
  const groups=groupCareerCompanies(companies,today);
  assert.deepEqual(groups.map(s=>s.count),[3,5]);
  assert.deepEqual(groups[0].businesses.map(g=>g.business),['product','si']);
  assert.deepEqual(groups[0].businesses[0].segments[0].companies.map(c=>c.id),['p','due']);
  assert.equal(groups[1].businesses.at(-1).segments[0].segment,'unknown');
  assert.equal(nextCareerDeadline({...due,deadline:'원문에 별도 표기',deadlineSort:undefined},today),'2026-12-09');
  assert.equal(hiringStatus(expired,today),'expired');
  assert.equal(hiringStatus(unknown,today),'unverified');
  assert.equal(isOpenBackend({...product,status:'재공고 감시'},today),false);
  assert.deepEqual(selectCompanies({companies},{today,business:'product',segment:'startup',hiring:'rolling'}).map(c=>c.id).sort(),['mixed','p']);
});

test('registry keeps worksites separate from listings and validates linked company identities',()=>{
  const site={name:'회사',address:'서울',sector:'정보처리',area:'서울',supplementaryAvailable:true,mmaPosting:false,
    careersUrl:'https://example.com/careers',companyId:data.companies[0].id};
  const withRegistry={...data,registry:{asOf:data.lastResearchDate,scope:'서울',sourceUrl:'https://example.com/registry',companies:[site]}};
  assert.equal(validateCareers(withRegistry),withRegistry);
  assert.throws(()=>validateCareers({...withRegistry,registry:{...withRegistry.registry,companies:[{...site,companyId:'absent-worksite'}]}}),/registry company link/);
  assert.throws(()=>validateCareers({...withRegistry,registry:{...withRegistry.registry,companies:[{...site,careersUrl:'javascript:bad'}]}}),/registry careers link/);
});

test('default startup order follows funding stage within each group and respects explicit sorts',()=>{
  const row=(id,stage,segment='startup')=>({
    ...filterFixture.companies[0],id,name:id,profile:{business:'product',segment,
      funding:stage?{stage,label:stage,source:'https://example.com/round',asOf:'2026-12-09'}:undefined}
  });
  const companies=[row('a','A'),row('b',null),row('c','B'),row('d','C'),row('e','B'),row('f','D'),
    row('g','seed'),row('h','pre-A'),row('i','pre-B'),row('other1','A','other'),row('other2','D','other')];
  const groups=(sort)=>groupCareerCompanies(companies,'2026-12-09',sort)[0].businesses[0].segments;
  const ids=group=>group.companies.map(c=>c.id);
  assert.deepEqual(ids(groups('priority')[0]),['f','d','c','e','i','a','h','g','b']);
  assert.deepEqual(ids(groups('priority')[1]),['other1','other2']);
  for(const sort of ['name','deadline','checked'])assert.deepEqual(ids(groups(sort)[0]),['a','b','c','d','e','f','g','h','i']);
});

test('sourced compensation and funding facts reject unsafe URLs and impossible check dates',()=>{
  const fixture=structuredClone(data);
  const profile=fixture.companies[0].profile={};
  const fact={label:'기업 신입 초봉',source:'https://example.com/salary',asOf:fixture.lastResearchDate};
  profile.salaryReference=fact;
  profile.funding={...fact,stage:'B'};
  profile.salaryChecked=fixture.lastResearchDate;
  assert.equal(validateCareers(fixture),fixture);
  profile.salaryReference={...fact,source:'javascript:bad'};
  assert.throws(()=>validateCareers(fixture),/salaryReference/);
  delete profile.salaryReference;
  profile.salaryChecked='2026-02-30';
  assert.throws(()=>validateCareers(fixture),/salary check date/);
  delete profile.salaryChecked;
  profile.funding={...fact,stage:''};
  assert.throws(()=>validateCareers(fixture),/funding stage/);
});

test('new graduate developer estimates require an ordered annual range, scope, basis, date and sources',()=>{
  const fixture=structuredClone(data);
  const profile=fixture.companies[0].profile={};
  const estimate={low:3200,high:3700,scope:'웹 백엔드 개발',confidence:'보통',
    basis:'같은 회사의 개발 신입 공고',checkedAt:fixture.lastResearchDate,sourceUrls:['https://example.com/job']};
  profile.salaryEstimate=estimate;
  assert.equal(validateCareers(fixture),fixture);
  for(const patch of [{low:0},{high:3100},{high:3700.25},{scope:''},{basis:''},{confidence:''},
    {checkedAt:'2050-01-01'},{sourceUrls:[]},{sourceUrls:['javascript:bad']}]) {
    profile.salaryEstimate={...estimate,...patch};
    assert.throws(()=>validateCareers(fixture),/salary estimate/);
  }
  delete profile.salaryEstimate;
  assert.equal(validateCareers(fixture),fixture);
});
