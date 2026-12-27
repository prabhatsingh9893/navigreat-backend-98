const hosts=new Set(['jobs.ashbyhq.com','jobs.lever.co','boards.greenhouse.io','job-boards.greenhouse.io','stripe.com','www.linkedin.com','internshala.com','in.indeed.com']);
function details(raw=''){
 const description=String(raw).replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/<[^>]{1,400}>/g,' ').replace(/&nbsp;|\s+/g,' ').slice(0,14000)
 const warning=/\b(?:pay (?:a |the )?(?:registration|training|processing|application) fee|refundable (?:security )?deposit required|send (?:your )?otp)\b/i.test(description)
 const stipend=description.match(/\bstipend\s*[:–-]\s*((?:₹|INR\b|Rs\.?)\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:to|[–-])\s*(?:(?:₹|INR\b|Rs\.?)\s*)?\d[\d,]*(?:\.\d{1,2})?)?(?:\s*(?:\/|per\s+)\s*(?:month|week|day)\b)?)/i)?.[1]
 return {description,warning,stipend}
}
async function checkLinks(jobs,request=fetch){
 // Never follow redirects or probe arbitrary URLs supplied by a listing.
 const queue=[...jobs], deadline=Date.now()+4000
 async function worker(){
  while(queue.length){
   const job=queue.shift()
   const valid=[]
   for(const link of [{url:job.url,name:job.source},...job.options||[]]){
    let u
    try{u=new URL(link.url)}catch{continue}
    if(u.protocol!=='https:'||u.port||u.username||u.password)continue
    if(Date.now()<deadline&&hosts.has(u.hostname)&&!u.searchParams.has('redirect')){
     try{
      const r=await request(u,{method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(1800)})
      if([404,410].includes(r.status))continue
      if(r.ok){
       link.reachable=true
       link.checkedAt=Date.now()
      }
     }catch{/* A timeout is not evidence that a position closed. */}
    }
    valid.push(link)
   }
   const first=valid.shift()
   job.url=first?.url
   job.source=first?.name
   job.options=valid
   job.reachable=!!first?.reachable
   job.checkedAt=first?.checkedAt
  }
 }
 await Promise.all(Array.from({length:4},worker))
 return jobs.filter(j=>j.url)
}
module.exports={details,checkLinks}
