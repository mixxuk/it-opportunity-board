import {loadCareers,validateCareers,selectCompanies,careerToday,careerScheduleStatus,nextCareerDeadline,careerStatuses,regionGroups,safeLink,groupCareerCompanies,isOpenBackend,hiringStatus,hiringLabels,businessLabels,segmentLabels} from './career-utils.js';
const q=(s,root=document)=>root.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opt=(v,label,current)=>`<option value="${esc(v)}"${v===current?' selected':''}>${esc(label)}</option>`;
const initial=()=>({query:'',status:'',region:'',stack:'',business:'',segment:'',hiring:'',sort:'priority'});
let registrySearch='',registryArea='',registryMatch='',registryPage=1;
let data=null,filters=initial(),saved=new Set(),onChange=()=>{},notify=()=>{},busy=false,failed=false,fallback=false,lastFetch=0,active=null,historyDate='';
try{const s=JSON.parse(localStorage.getItem('next-opportunity-careers-saved')||'[]');if(Array.isArray(s))saved=new Set(s.filter(x=>typeof x==='string'));}catch{}
const view=()=>location.hash.split('/')[2]||'all';
export const isCareerRoute=()=>/^#\/careers(?:\/|$)/.test(location.hash);
const badge=c=>`<span class="pill ${c.status==='지원 검토'?'new':['재공고 감시','지정 대기'].includes(c.status)?'closed':'caution'}">${esc(c.status)}</span>`;
const href=(url,label,cls='',allowHttp=false)=>safeLink(url,allowHttp)?`<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`:'';
export function careerBanner(){
  return `<a href="#/careers" class="career-banner"><span class="career-banner-icon" aria-hidden="true">↗</span><div><span class="career-kicker">CAREER / 산업기능요원</span><h2>산업기능요원 채용 보드</h2><p>보충역 채용, 병무청 지정업체와 회사별 지원 조건을 확인하세요.</p></div><span class="career-banner-count">${data?data.companies.length+'개 회사 기록':'채용 보드 열기'}<b aria-hidden="true">→</b></span></a>`;
}
export function renderCareerStatus(){
  const panel=q('#update-status');if(!panel)return;
  panel.hidden=false;
  if(!data){panel.innerHTML=`<div class="update-status-main"><span class="update-tag">채용 조사 자료 ${failed?'연결 확인 필요':'불러오는 중'}</span><a href="#/all">활동 공고 보기 →</a></div>`;return;}
  const {next,overdue,daysLabel}=careerScheduleStatus(data.automation,data.updatedAt);
  const time=next?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'numeric',minute:'2-digit'}).format(next):'';
  const scheduleDescription=next?`채용은 매주 ${daysLabel} ${time} 전후, 해커톤·부트캠프·공모전은 3일마다 별도로 조사해요.`:'해커톤·부트캠프·공모전은 3일마다 별도로 조사해요.';
  const date=next?new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',weekday:'short',hour:'numeric',minute:'2-digit'}).format(next):'';
  panel.innerHTML=`<div class="update-status-main"><div><span class="update-tag${failed||overdue?' delayed':''}">↻ ${failed?'새 자료 연결 확인 필요':overdue?'채용 갱신 확인 필요':next?`매주 ${daysLabel} 채용 조사`:'채용 조사 기록'}</span><span class="update-date">마지막 조사 <strong>${esc(data.lastResearchDate)}</strong></span>${next?`<span class="update-date">다음 예정 <strong>${esc(date)} 전후</strong> · 한국시간</span>`:''}</div><button class="refresh-data" data-career-refresh ${busy?'disabled':''}>${busy?'불러오는 중…':'최신 채용 목록 불러오기 ↻'}</button></div><p class="update-description">${failed?'새 자료를 불러오지 못해 마지막 자료를 유지해요.':overdue?'예정 시각 이후 새 조사 기록이 없어요. 마지막 조사일을 확인해 주세요.':fallback?'현재 사이트에 보관된 자료를 표시해요. 최신 자료 연결은 다시 확인해 주세요.':scheduleDescription}</p>`;
  q('#footer-note').textContent=`채용 마지막 조사 ${data.lastResearchDate} · 회사 기록 ${data.companies.length}개 · 회사별 확인일은 서로 달라요.`;
}
export async function refreshCareers(manual=false){
  if(busy||(!manual&&(document.hidden||q('#detail')?.open||(q('#career-search')===document.activeElement||q('#registry-search')===document.activeElement)||Date.now()-lastFetch<60000)))return;
  busy=true;if(isCareerRoute())renderCareerStatus();
  try{
    const embedded=q('#embedded-careers');
    const result=embedded?{data:validateCareers(JSON.parse(embedded.textContent)),fallback:false}:await loadCareers();
    if(result.fallback&&data)throw Error('Retaining current career records');
    const changed=JSON.stringify(data)!==JSON.stringify(result.data);
    data=result.data;fallback=result.fallback;failed=false;lastFetch=Date.now();
    if(changed)onChange();
    if(manual)notify(fallback?'보관된 채용 자료예요. 조사일을 확인해 주세요.':changed?'채용 자료를 반영했어요.':'현재 게시된 최신 채용 자료예요.');
  }catch(error){
    failed=true;if(!data)onChange();
    if(manual)notify('채용 자료를 불러오지 못했어요. 기존 자료는 유지해요.');
    console.warn('Career refresh failed',error.message);
  }finally{busy=false;if(isCareerRoute())renderCareerStatus();}
}
export function renderCareerPage(){
  const main=q('#main');
  if(!data){main.innerHTML=`<div class="empty"><h1>${failed?'채용 자료를 불러오지 못했어요.':'채용 기록을 불러오고 있어요…'}</h1>${failed?'<button class="refresh-data" data-career-refresh>다시 시도</button>':''}</div>`;return;}
  const current=view(),candidates=data.companies.filter(c=>c.candidate).length;
  const today=careerToday();
  const backend=data.companies.filter(c=>isOpenBackend(c,today)).length;
  const rolling=data.companies.filter(c=>hiringStatus(c,today)==='rolling').length;
  const tabs=[['all','회사 목록'],['registry','병무청 지정업체'],['updates','날짜별 업데이트'],['candidates',`신규 지정 추적 ${candidates}`],['saved',`저장한 회사 ${saved.size}`]];
  main.innerHTML=`<nav class="crumb" aria-label="현재 위치"><a href="#/">홈</a><span>/</span><span aria-current="page">산업기능요원 채용</span></nav>
    <section class="career-heading"><div><h1>산업기능요원 <span class="accent">채용 보드</span></h1>
    <p>언어 제한 없이 백엔드 공고를 먼저 살펴보고, 회사별 신입 지원 조건과 보충역 신규 편입 근거를 확인하세요.</p>
    <div class="scope-tags"><span>서울 · 판교 · 용인 · 수원 · 화성</span><span>부산권 · 대구권</span></div></div>
    <aside class="career-summary"><strong>${data.companies.length}<small>개 회사 기록</small></strong><p>재공고 감시 · 신규 지정 추적 포함</p>
    <div><span>백엔드 접수 확인 <b>${backend}</b></span><span>상시채용 <b>${rolling}</b></span></div><small>마지막 조사 ${esc(data.lastResearchDate)}</small></aside></section>
    <nav class="career-tabs" aria-label="채용 보기">${tabs.map(([k,label])=>`<a href="#/careers${k==='all'?'':'/'+k}" class="${current===k?'selected':''}"${current===k?' aria-current="page"':''}>${label}</a>`).join('')}</nav><div id="career-content"></div>`;
  if(current==='updates')renderHistory();
  else if(current==='registry')renderRegistry();
  else renderCompanies(current);
}
function selectFilter(key,label,options){
  return `<label class="career-select"><span>${label}</span><select id="career-${key}">${options.map(([v,l])=>opt(v,l,filters[key])).join('')}</select></label>`;
}
function renderCompanies(current){
  const researchDate=esc(data.lastResearchDate);
  const title={saved:'저장한 회사',candidates:'신규 지정 추적',all:'채용 중인 회사 찾기'}[current]||'회사 목록';
  const statusOptions=[['','전체 상태'],...careerStatuses.map(s=>[s,s])];
  const regions=['서울','판교','용인','수원','화성',...Object.keys(regionGroups)];
  q('#career-content').innerHTML=`
    ${current==='candidates'?'<div class="notice"><span>ⓘ</span><span>신규 지정 절차를 추적한 사업장이에요. 회사별 최종 선정 결과와 시행일, 신규 편입 수용 여부는 개별 기록에서 확인하세요.</span></div>':''}
    <div class="career-list-intro"><div><h2>${title}</h2><p>스타트업은 각 그룹 안에서 최근 공개된 투자 라운드가 높은 순으로 보여요.</p></div>
    <details class="career-legend"><summary>분류 · 조사 범위</summary>
    <dl><dt>Product-driven · SI/SM</dt><dd>해당 직무에서 자체 제품을 개발·운영하는지, 고객사 시스템을 구축·운영하는지에 따라 분류해요.</dd>
    <dt>빅테크 · 스타트업 · 그 외</dt><dd>대규모 기술 플랫폼 운영사는 빅테크로, 기업 소개나 기업 자료에서 스타트업으로 확인된 회사는 스타트업으로 표시해요. 근거가 부족한 회사는 분류 확인 중으로 남겨요.</dd>
    <dt>투자 단계</dt><dd>기본 정렬에서는 후기 투자부터 시리즈 C, B, A, 초기 투자 순으로 보여요. 단계를 비교하기 어려운 회사는 그룹 끝에 모아요.</dd>
    <dt>개발 신입 예상 초봉</dt><dd>개발 경력 0년을 기준으로 추정한 세전 연봉 범위예요. 적용 직무를 함께 표시하며, 회사 상세에서 산정 근거와 출처를 확인할 수 있어요.</dd>
    <dt>신입 제시 연봉 · 참고 초봉</dt><dd>해당 직무의 신입 제시액과 회사 단위 초봉·과거 공고 등 참고 자료를 구분해요. 금액 옆에서 출처와 조사일을 확인할 수 있어요.</dd>
    <dt>상시채용</dt><dd>모집 원문에서 상시채용을 명시한 회사는 청록색으로 표시해요. 채용 시 마감과 기한 미표시는 따로 표시해요.</dd>
    <dt>지원 검토 · 조건 확인</dt><dd>채용 접수, 신입·학력 조건, 병역지정 및 신규 편입 여부는 각각 확인해요. 회사 상세에서 검토 근거를 볼 수 있어요.</dd>
    <dt>조사 범위 · ${researchDate}</dt><dd>${esc(data.coverage)}</dd></dl></details></div>
    <div class="toolbar career-toolbar"><label class="search-wrap"><span aria-hidden="true">⌕</span><input type="search" id="career-search" placeholder="회사, 기술, 근무지로 검색" aria-label="채용 회사 검색" value="${esc(filters.query)}"></label>
    ${selectFilter('sort','그룹 내 정렬',[['priority','기본 · 스타트업 투자 단계순'],['deadline','마감일 가까운 순'],['checked','최근 확인순'],['name','회사 이름순']])}</div>
    <div class="career-filter-row">
    ${selectFilter('business','사업 유형',[['','전체 유형'],...Object.entries(businessLabels)])}
    ${selectFilter('segment','기업 분류',[['','전체 기업'],...Object.entries(segmentLabels)])}
    ${selectFilter('hiring','모집 방식',[['','전체 모집'],...Object.entries(hiringLabels)])}
    <button class="reset-btn" data-career-reset>필터 초기화</button></div>
    <details class="career-more-filters"${filters.status||filters.stack||filters.region?' open':''}><summary>근무지 · 기술 · 검토 상태</summary>
    <div class="career-filter-row">
    ${selectFilter('region','근무지',[['','전체 근무지'],...regions.map(v=>[v,v])])}
    ${selectFilter('stack','기술',[['','전체 기술'],['java','Java · Spring · Kotlin'],['node','Node.js · TypeScript'],['other','게임 · 보안 · 기타 IT']])}
    ${selectFilter('status','검토 상태',statusOptions)}</div></details>
    <div class="result-meta"><span id="career-result-count" aria-live="polite"></span></div>
    <div id="career-results"></div>`;
  renderCompanyList(current);
  q('#career-search').addEventListener('input',e=>{filters.query=e.target.value;renderCompanyList(current);});
  for(const key of ['sort','status','region','stack','business','segment','hiring']){
    q('#career-'+key).addEventListener('change',e=>{filters[key]=e.target.value;renderCompanyList(current);});
  }
}
function sourcedFact(fact) {
  return `<strong>${esc(fact.label)}</strong> ${href(fact.source,'출처','career-inline-source')}
    <small>${esc(fact.asOf)} 조사</small>`;
}
function estimateSummary(estimate,detail) {
  const amount=n=>n.toLocaleString('ko-KR');
  const range=estimate.low===estimate.high ? amount(estimate.low) : `${amount(estimate.low)}~${amount(estimate.high)}`;
  const summary=`<strong>세전 연 ${range}만원</strong><small>개발 경력 0년 · ${esc(estimate.scope)} · 신뢰도 ${esc(estimate.confidence)}</small>`;
  if (!detail) return summary;
  const links=estimate.sourceUrls.map((url,i)=>{
    const domain=new URL(url).hostname.replace(/^www\./,'');
    return href(url,`근거 ${i+1} · ${domain}`,'career-inline-source');
  }).join(' ');
  return `${summary}<p>${esc(estimate.basis)}</p><small>${esc(estimate.checkedAt)} 산정 · ${links}</small>`;
}
function profileFacts(profile={},detail=false) {
  const checked=profile.salaryChecked ? ` <small>${esc(profile.salaryChecked)} 조사</small>` : '';
  const facts=[['신입 제시 연봉', profile.salary ? sourcedFact(profile.salary) :
    `<span class="career-salary-unknown">금액 미확인</span>${checked}`]];
  if (profile.salaryEstimate) facts.push(['개발 신입 예상 초봉',estimateSummary(profile.salaryEstimate,detail)]);
  if (detail && !profile.salaryEstimate && profile.salaryEstimateNote) facts.push(['개발 신입 예상 초봉',esc(profile.salaryEstimateNote)]);
  if (profile.salaryReference) facts.push(['참고 초봉',sourcedFact(profile.salaryReference)]);
  if (profile.segment==='startup') {
    facts.push(['공개 투자 단계',profile.funding ? sourcedFact(profile.funding) : '단계 미확인']);
  }
  return facts;
}
function profileRows(profile,detail=false) {
  return profileFacts(profile,detail).map(([label,value])=>
    `<div${detail?' class="detail-item full"':''}><dt>${label}</dt><dd>${value}</dd></div>`).join('');
}
function hiringLabel(c,today){
  const state=hiringStatus(c,today);
  return `<span class="career-hiring-label${state==='rolling'?' rolling':''}">${esc(hiringLabels[state])}</span>`;
}
function companyCard(c,today,latest){
  const state=hiringStatus(c,today),profile=c.profile||{};
  const next=filters.sort==='deadline'?nextCareerDeadline(c,today):null;
  return `<article class="career-card${state==='rolling'?' career-rolling':''}">
    <div class="card-top">${hiringLabel(c,today)}${badge(c)}${c.candidate?'<span class="pill">신규 지정 추적</span>':''}</div>
    <button class="save-btn" data-career-save="${c.id}" aria-label="${esc(c.name)} ${saved.has(c.id)?'저장 해제':'저장'}" aria-pressed="${saved.has(c.id)}">${saved.has(c.id)?'★':'☆'}</button>
    <h5><button class="card-title" data-career-open="${c.id}">${esc(c.name)}</button></h5>
    <p class="career-role">${esc(c.role)}</p>
    <dl class="career-card-facts">
    ${profileRows(profile)}
    <div><dt>신입 지원 조건</dt><dd>${esc(c.eligibility)}</dd></div>
    <div><dt>보충역 편입</dt><dd>${esc(c.military)}</dd></div>
    <div><dt>근무지</dt><dd>${esc(c.region)}</dd></div>
    <div><dt>직무 · 기술</dt><dd>${esc(c.stack)}</dd></div>
    <div><dt>마감 · 접수</dt><dd>${next?`<strong>${esc(next)}</strong><br>`:''}${esc(c.deadline)}
    ${href(profile.hiringUrl,'모집 근거','career-inline-source')}</dd></div></dl>
    <div class="card-bottom"><span class="career-checked">원문 확인 ${esc(c.checked)}${latest?` · ${esc(latest.type)}`:''}</span>
    <button class="detail-btn" data-career-open="${c.id}">조건 · 출처 보기 ↗</button></div></article>`;
}
function renderCompanyList(current=view()){
  const today=careerToday(),list=selectCompanies(data,{...filters,view:current,saved,today});
  const sections=groupCareerCompanies(list,today,filters.sort);
  q('#career-result-count').innerHTML=`<strong>${list.length}개</strong> 회사 · 전체 기록 ${data.companies.length}개`;
  const latest=new Map(data.events.filter(e=>e.date===data.lastResearchDate).map(e=>[e.companyId,e]));
  q('#career-results').innerHTML=sections.map(section=>`<section class="career-role-section">
    <header><h2>${section.backend?'접수 확인된 백엔드 채용':'그 밖의 직무 · 추적 중인 회사'}</h2><span>${section.count}개</span></header>
    ${section.businesses.map(group=>`<section class="career-business-group"><h3>${businessLabels[group.business]} <small>${group.count}개</small></h3>
      ${group.segments.map(({segment,companies})=>`<section class="career-segment-group"><h4>${segmentLabels[segment]} <small>${companies.length}개</small></h4>
      <div class="career-results">${companies.map(c=>companyCard(c,today,latest.get(c.id))).join('')}</div></section>`).join('')}
    </section>`).join('')}</section>`).join('')||`<div class="empty"><h2>${current==='saved'&&!saved.size?'아직 저장한 회사가 없어요':'조건에 맞는 기록이 없어요'}</h2>
      <p>${current==='saved'&&!saved.size?'회사 카드의 별표를 눌러 저장해 보세요.':'필터를 조정하면 다른 회사 기록도 볼 수 있어요.'}</p><button data-career-reset>필터 초기화</button></div>`;
}
function renderRegistry(){
  const registry=data.registry;
  const content=q('#career-content');
  if(!registry?.companies?.length){
    content.innerHTML='<div class="empty"><h2>지정업체 명부를 불러오지 못했어요</h2><button data-career-refresh>최신 자료 불러오기</button></div>';
    return;
  }
  const sites=registry.companies;
  const areas=[...new Set(sites.map(c=>c.area).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
  const placed=sites.filter(c=>c.supplementaryAvailable).length;
  const withPosting=sites.filter(c=>c.mmaPosting).length;
  content.innerHTML=`
    <div class="career-list-intro"><div><h2>병무청 지정업체 명부</h2><p>${esc(registry.scope)}</p></div></div>
    <div class="career-registry-summary"><div><strong>${sites.length}개</strong> 사업장</div><div><strong>${placed}개</strong> 보충역 배정 필터 일치</div><div><strong>${withPosting}개</strong> 배정 · 공고 필터 동시 일치</div></div>
    <p class="career-registry-note">${esc(registry.asOf)} 기준 · ${href(registry.sourceUrl,'병무청 원문','career-inline-source')}<br>명부는 사업장 단위예요. 병역일터 필터에 잡히지 않아도 자사 공고가 있을 수 있어요. 신입 채용과 신규 편입 조건은 회사별 공고에서 확인하세요.</p>
    <div class="toolbar career-toolbar"><label class="search-wrap"><span aria-hidden="true">⌕</span><input type="search" id="registry-search" aria-label="지정업체 검색" placeholder="업체명, 주소, 생산품으로 검색" value="${esc(registrySearch)}"></label></div>
    <div class="career-filter-row"><label class="career-select"><span>권역</span><select id="registry-area">${opt('','전체 권역',registryArea)}${areas.map(area=>opt(area,area,registryArea)).join('')}</select></label>
    <label class="career-select"><span>병무청 기준</span><select id="registry-match">${[['','전체 사업장'],['placed','보충역 배정 필터 일치'],['posting','배정 · 공고 필터 동시 일치'],['noPosting','보충역 배정 업체 중 공고 필터 미포함']].map(([v,l])=>opt(v,l,registryMatch)).join('')}</select></label></div>
    <div id="registry-count" class="result-meta" aria-live="polite"></div><div id="registry-list"></div>`;
  const update=()=>{registryPage=1;renderRegistryList();};
  q('#registry-search').addEventListener('input',e=>{registrySearch=e.target.value;update();});
  q('#registry-area').addEventListener('change',e=>{registryArea=e.target.value;update();});
  q('#registry-match').addEventListener('change',e=>{registryMatch=e.target.value;update();});
  renderRegistryList();
}
function renderRegistryList(){
  const words=registrySearch.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const sites=data.registry.companies.filter(c=>{
    if(registryArea&&c.area!==registryArea)return false;
    if(registryMatch==='placed'&&!c.supplementaryAvailable)return false;
    if(registryMatch==='posting'&&!c.mmaPosting)return false;
    if(registryMatch==='noPosting'&&(!c.supplementaryAvailable||c.mmaPosting))return false;
    const haystack=[c.name,c.address,c.area,c.sector,c.product].join(' ').toLocaleLowerCase();
    return words.every(word=>haystack.includes(word));
  });
  const pageSize=30,pages=Math.max(1,Math.ceil(sites.length/pageSize));
  registryPage=Math.min(pages,Math.max(1,registryPage));
  const start=(registryPage-1)*pageSize;
  const companies=new Map(data.companies.map(c=>[c.id,c]));
  q('#registry-count').textContent=sites.length?`${sites.length}개 사업장 중 ${start+1}–${Math.min(start+pageSize,sites.length)}번째`:'검색 결과 0개';
  const detail=(c)=>companies.has(c.companyId)?`<button class="detail-btn" data-career-open="${esc(c.companyId)}">회사 기록 보기 ↗</button>`:'';
  const listing=sites.slice(start,start+pageSize).map(c=>`<li>
    <div class="registry-company"><strong>${esc(c.name)}</strong><span>${esc(c.address)}</span><span>${esc([c.sector,c.product].filter(Boolean).join(' · '))}</span>${profileFacts(companies.get(c.companyId)?.profile).map(([label,value])=>`<span>${label} · ${value}</span>`).join('')}</div>
    <div class="registry-checks"><span>${c.supplementaryAvailable?'보충역 배정 필터 일치':'보충역 배정 필터 미포함'}</span>
    <span>${c.mmaPosting?'배정 · 공고 필터 동시 일치':'배정 · 공고 필터 동시 일치 외'}</span></div>
    <div class="registry-source"><span>${esc(c.lookupStatus||'개별 채용 확인 전')}</span>
    ${href(c.registryUrl,'지정업체 원문','career-inline-source')} ${href(c.careersUrl,c.careersLabel||'기업 채용 페이지','career-inline-source',true)} ${detail(c)}</div></li>`).join('');
  q('#registry-list').innerHTML=listing?`<ul class="career-registry-list">${listing}</ul>${pages>1?`<nav class="registry-paging" aria-label="지정업체 목록 페이지">
    <button data-registry-page="${registryPage-1}" ${registryPage===1?'disabled':''}>이전</button><span>${registryPage} / ${pages}쪽</span><button data-registry-page="${registryPage+1}" ${registryPage===pages?'disabled':''}>다음</button></nav>`:''}`:
    '<div class="empty"><h3>조건에 맞는 사업장이 없어요</h3><p>검색어나 권역을 바꾸면 다른 사업장을 볼 수 있어요.</p></div>';
}
function eventCard(e){
  const company=data.companies.find(c=>c.id===e.companyId);
  return `<article class="career-event"><div class="career-event-meta"><span class="pill ${e.type==='마감'?'closed':e.type==='추가'?'new':'caution'}">${esc(e.type)}</span><button data-career-open="${e.companyId}">${esc(company?.name||e.companyId)} ↗</button></div><h3>${esc(e.title)}</h3><dl><div><dt>이전</dt><dd>${esc(e.before)}</dd></div><div><dt>변경 후</dt><dd>${esc(e.after)}</dd></div><div class="career-action"><dt>다음 행동</dt><dd>${esc(e.action)}</dd></div></dl>${href(e.url,e.sourceLabel||'근거 원문','text-link')}</article>`;
}
function renderHistory(){
  const runs=[...data.runs].sort((a,b)=>b.date.localeCompare(a.date));
  if(!runs.some(r=>r.date===historyDate))historyDate=runs[0]?.date;
  q('#career-content').innerHTML=`<div class="career-list-intro"><div><h2>무엇이 달라졌는지, 날짜별로.</h2><p>추가·변경·정정·마감 기록을 이전 내용과 나란히 확인하세요.</p></div></div><div class="career-history-layout"><nav class="career-run-nav" aria-label="조사일 선택">${runs.map(r=>`<button data-career-date="${r.date}" aria-pressed="${r.date===historyDate}" class="${r.date===historyDate?'selected':''}"><strong>${esc(r.date)}</strong><span>${esc(r.summary)}</span></button>`).join('')}</nav><section id="career-history-detail" aria-live="polite"></section></div>`;
  renderRun();
}
function renderRun(){
  const run=data.runs.find(r=>r.date===historyDate);if(!run)return;
  const events=data.events.filter(e=>e.date===run.date);
  q('#career-history-detail').innerHTML=`<header class="career-run-heading"><span class="career-kicker">RESEARCH LOG / ${esc(run.date)}</span><h2>${esc(run.summary)}</h2><details><summary>이날의 조사 범위 · 확인 한계</summary><p>${esc(run.coverage)}</p>${(run.sources||[]).map(s=>href(s.url,s.label,'text-link')).join(' ')}</details></header><div class="career-event-list">${events.map(eventCard).join('')||'<div class="notice">해당 날짜는 기준 기록입니다. 개별 변경 이력이 저장되지 않은 내용은 추정하지 않았어요.</div>'}</div>`;
}
function openCompany(id){
  const c=data?.companies.find(c=>c.id===id);if(!c)return;active=id;
  const row=(label,text)=>`<div class="detail-item full"><dt>${label}</dt><dd>${esc(text)}</dd></div>`;
  const profile=c.profile||{};
  const business=businessLabels[profile.business]||businessLabels.unknown;
  const segment=segmentLabels[profile.segment]||segmentLabels.unknown;
  const evidence=href(profile.evidenceUrl,'사업 유형 근거','career-inline-source');
  const segmentEvidence=href(profile.segmentEvidenceUrl,'기업 분류 근거','career-inline-source');
  const classification=`<div class="detail-item full"><dt>사업 유형 · 기업 분류</dt>
    <dd>${esc(business)} · ${esc(segment)}${profile.classificationNote?`<br>${esc(profile.classificationNote)}`:''} ${evidence} ${segmentEvidence}</dd></div>`;
  const salary=profileRows(profile,true);
  const hiring=`<div class="detail-item full"><dt>접수 확인</dt><dd>${hiringLabel(c,careerToday())}
    ${profile.hiringChecked?`<small>${esc(profile.hiringChecked)} 확인</small>`:''} ${href(profile.hiringUrl,'모집 근거','career-inline-source')}</dd></div>`;
  const history=data.events.filter(e=>e.companyId===id).sort((a,b)=>b.date.localeCompare(a.date));
  q('#detail-body').innerHTML=`<div class="detail-content"><div class="detail-top"><div class="card-top">${badge(c)}${c.candidate?'<span class="pill">신규 지정 추적</span>':''}</div><button class="close-btn" data-close aria-label="회사 상세 닫기" autofocus>×</button></div><h2 id="detail-title">${esc(c.name)}</h2><p class="detail-summary">${esc(c.role)}</p><div class="notice career-detail-notice">회사 원문 확인일 <strong>${esc(c.checked)}</strong> · 현재 접수와 편입 조건은 지원 전 다시 확인하세요.</div><dl class="detail-grid">${classification}${salary}${hiring}${row('실제 근무지',c.region)}${row('직무 · 기술',c.stack)}${row('신입 · 학력 · 휴학생 조건',c.eligibility)}${row('병역지정 · 보충역 신규 편입',c.military)}${row('플랫폼별 모집 상태 · 마감',c.deadline)}${row('걸림돌 · 확인할 내용',c.note)}</dl><div class="detail-actions"><button class="detail-save" data-career-save="${c.id}" aria-pressed="${saved.has(c.id)}">${saved.has(c.id)?'★ 저장됨':'☆ 회사 저장하기'}</button></div><h3 class="career-source-title">공고와 근거 원문</h3><div class="career-source-links">${c.links.map(s=>href(s.url,s.label)).join('')||'<p>기존 기록에 직접 링크가 없어요. 확인된 링크만 표시합니다.</p>'}</div>${history.length?`<details class="career-company-history"><summary>이 회사의 변경 이력 · ${history.length}건</summary>${history.map(e=>`<div><strong>${esc(e.date)} · ${esc(e.type)}</strong><p>${esc(e.title)}</p><p>이전: ${esc(e.before)}<br>변경 후: ${esc(e.after)}<br>다음 행동: ${esc(e.action)}</p>${href(e.url,e.sourceLabel||'출처','text-link')}</div>`).join('')}</details>`:''}<p class="detail-foot">자료를 다시 불러와도 원문 확인일은 바뀌지 않아요.<br>지원 검토·조건 확인은 합격이나 편입 가능 확정을 의미하지 않아요.</p></div>`;
  const dialog=q('#detail');if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
}
function saveCompany(id){
  if(saved.has(id))saved.delete(id);else saved.add(id);
  try{localStorage.setItem('next-opportunity-careers-saved',JSON.stringify([...saved]));notify(saved.has(id)?'저장한 회사에 추가했어요.':'회사 저장을 해제했어요.');}catch{notify('현재 브라우저에서 임시로 저장해요.');}
  if(isCareerRoute())renderCareerPage();
  if(active===id&&q('#detail').open)openCompany(id);
}
export async function initCareers(callbacks){
  onChange=callbacks.onChange;notify=callbacks.notify;
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-career-refresh'))refreshCareers(true);
    if(b.dataset.registryPage){registryPage=Number(b.dataset.registryPage);renderRegistryList();q('#registry-count').scrollIntoView({block:'start'});q('#registry-count').setAttribute('tabindex','-1');q('#registry-count').focus({preventScroll:true});}
    if(b.dataset.careerOpen)openCompany(b.dataset.careerOpen);
    if(b.dataset.careerSave)saveCompany(b.dataset.careerSave);
    if(b.hasAttribute('data-career-reset')){filters=initial();renderCareerPage();}
    if(b.dataset.careerDate){historyDate=b.dataset.careerDate;renderHistory();q('[data-career-date="'+historyDate+'"]')?.focus();}
  });
  q('#detail').addEventListener('close',()=>{active=null;});
  window.addEventListener('hashchange',()=>{filters=initial();if(isCareerRoute())renderCareerPage();});
  setInterval(()=>refreshCareers(),5*60*1000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCareers();});
  await refreshCareers();
}

