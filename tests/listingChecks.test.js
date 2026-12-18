const test=require('node:test')
const assert=require('node:assert/strict')
const {checkLinks,details}=require('../utils/listingChecks')
test('404 and 410 removed, blocked link retained, alternate promoted',async()=>{
 const url='https://jobs.lever.co/'
 const jobs=[{url:url+'404',options:[{url:url+'200',name:'Company'}]},{url:url+'410'},{url:url+'403'}]
 const results=await checkLinks(jobs,async u=>({status:Number(u.pathname.slice(1)),ok:u.pathname==='/200'}))
 assert.equal(results.length,2)
 assert.equal(results[0].reachable,true)
 assert.equal(results[1].reachable,false)
})
test('no requests to unknown domains or unsafe schemes',async()=>{
 let calls=0
 const jobs=await checkLinks([{url:'https://example.com'},{url:'javascript:void(0)'}],()=>{calls++})
 assert.equal(calls,0)
 assert.equal(jobs.length,1)
})
test('fee warning',()=>{
 assert.equal(details('Pay a registration fee before interview').warning,true)
 assert.equal(details('No application fee').warning,false)
})
