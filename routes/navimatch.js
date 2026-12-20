const express = require('express');
if(require.main===module)require('dotenv').config({path:require('path').join(__dirname,'../.env')});
const indiaSearch = require('../utils/indiaSearch');
const router = express.Router();
const boards = ['stripe','cloudflare','databricks','inmobi','razorpaysoftwareprivatelimited','verkada','mongodb','twilio','rubrik','okta','zscaler'];
const sources = boards.map(id => ['https://boards-api.greenhouse.io/v1/boards/'+id+'/jobs',id==='razorpaysoftwareprivatelimited'?'Razorpay':id]);
for (const id of ['paytm','meesho','cred']) sources.push(['https://api.lever.co/v0/postings/'+id+'?mode=json',id]);
for(const id of ['cognition','sarvam','composio','notion','ramp','perplexity','replit','supabase','elevenlabs'])sources.push(['https://api.ashbyhq.com/posting-api/job-board/'+id,id]);
const {details,checkLinks}=require('../utils/listingChecks');
async function readBoard(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {signal: AbortSignal.timeout(attempt ? 6000 : 8500)});
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) || Array.isArray(data?.jobs)) return data;
        throw Error('Invalid board response');
      }
      if (res.status < 500) break;
    } catch (err) {
      if (attempt) throw err;
    }
  }
  throw Error('Board unavailable');
}
function normalize(data,company) {
  const rows = Array.isArray(data)?data:data.jobs;
  return rows.flatMap(r=>{
    const title=r.title||r.text||'', location=(typeof r.location==='string'?r.location:r.location?.name)||r.categories?.location||'Location unspecified';
    const url=r.absolute_url||r.hostedUrl||r.jobUrl;
    if(r.isListed===false||(!/\b(interns?|internships?|co-op|apprentice|trainee)\b/i.test(title)&&r.employmentType!=='Intern')||!/^https:\/\//i.test(url))return [];
    return [{...details(r.descriptionPlain||r.content||r.description||''),direct:true,title,company:r.company_name||company,url,location,remote:r.isRemote||r.workplaceType==='remote'||/remote/i.test(location+' '+title)}];
  });
}
let cache, pending;
const searches=new Map();
const calls=[];
router.get('/search',async(req,res)=>{
  const term=String(req.query.q||'').toLowerCase().trim().replace(/\s+/g,' ');
  if(term.length>80||/[@\r\n]|\d{7}/.test(term))return res.status(400).json({status:'invalid'});
  const page=Number(req.query.page||1);
  const now=Date.now();
  for(const [k,v] of searches)if(v.until<now)searches.delete(k);
  if(!term&&page===1&&cache?.jsearch==='ok'&&now-cache.time<21600000){
    return res.json({status:'ok',jobs:cache.jobs.filter(j=>j.source),more:!!baseCursor});
  }
  const key=JSON.stringify([term,page]);
  const prev=searches.get(JSON.stringify([term,page-1]));
  const cursor=!term&&page===2?baseCursor:prev?.cursor;
  if(!Number.isSafeInteger(page)||page<1||(page>1&&!cursor))return res.status(400).json({status:'expired'});
  let entry=searches.get(key);
  if(!entry){
    while(calls.length&&calls[0]<now-3600000)calls.shift();
    if(calls.length>=15)return res.status(429).json({status:'http-429'});
    calls.push(now);
    entry={until:now+21600000,result:indiaSearch(undefined,fetch,term,cursor)};
    searches.set(key,entry);
  }
  const result=await entry.result;
  entry.cursor=result.cursor;
  if(!term&&page===1)baseCursor=result.cursor;
  if(result.status!=='ok')entry.until=Math.min(entry.until,now+60000);
  res.json({status:result.status,jobs:result.jobs,more:!!result.cursor&&result.cursor!==cursor});
});
let baseCursor;
async function collect(){
  const search=indiaSearch();
  const responses=await Promise.allSettled(sources.map(async ([url,company])=>{
    const data=await readBoard(url);
    const jobs=normalize(data,company);
    if(url.startsWith('https://boards-api.greenhouse.io/')){
      // Fetch individual India descriptions instead of downloading full boards.
      await Promise.allSettled(jobs.filter(j=>/india|bengaluru|bangalore|mumbai|hyderabad|pune/i.test(j.location)).slice(0,4).map(async job=>{
        const id=data.jobs.find(r=>r.absolute_url===job.url)?.id;
        if(!Number.isInteger(id))return;
        const detail=await fetch(url+'/'+id,{signal:AbortSignal.timeout(3500)});
        if(detail.ok)Object.assign(job,details((await detail.json()).content));
      }));
    }
    return checkLinks(jobs);
  }));
  const ok=responses.filter(r=>r.status==='fulfilled');
  const india=await search;
  baseCursor=india.cursor;
  if(!ok.length && !india.jobs.length && cache?.jobs.length && Date.now()-cache.time<86400000)return {...cache,stale:true};
  const unique=new Map();
  for(const job of ok.flatMap(r=>r.value))unique.set(job.url.split('?')[0]+(job.url.includes('gh_jid=')?job.url.split('gh_jid=')[1]:'') ,job);
  for(const job of india.jobs)unique.set(job.url,job);
  cache={jobs:[...unique.values()],failedBoards:sources.filter((_,i)=>responses[i].status==="rejected").map(([,name])=>name),checked:ok.length+Number(india.status==='ok'),total:sources.length+Number(india.status!=='off'),jsearch:india.status,indiaCount:india.jobs.length,time:Date.now()};
  return cache;
}
router.get('/',async(req,res)=>{
  if(cache&&Date.now()-cache.time<(cache.checked||cache.jsearch!=='off'?21600000:60000))return res.json(cache);
  pending ||= collect().finally(()=>{pending=null});
  try{res.json(await pending)}catch{res.sendStatus(503)}
});
module.exports=router;
if(require.main===module)express().use('/api/navimatch',router).listen(5088,'127.0.0.1');
