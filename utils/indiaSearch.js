const {details,checkLinks}=require('./listingChecks');
// Only public job search terms, never resume text.
module.exports=async function indiaSearch(key=process.env.JSEARCH_API_KEY,request=fetch,term='',cursor=''){
  if(!key)return {status:'off',jobs:[]};
  try{
    const url=new URL('https://api.openwebninja.com/jsearch/search-v2');
    url.search=new URLSearchParams({query:(term+' internships in India').trim(),country:'in',language:'en'});
    if(cursor)url.searchParams.set('cursor',cursor);
    const response=await request(url,{headers:{'x-api-key':key},signal:AbortSignal.timeout(18000),redirect:'error'});
    if(!response.ok)return {status:'http-'+response.status,jobs:[]};
    const {data}=await response.json();
    const listings=Array.isArray(data)?data:data?.jobs;
    if(!Array.isArray(listings))throw Error('Invalid response');
    const jobs=new Map();
    for(const item of listings){
      const {job_country:country,job_title:title,job_apply_link:link,employer_name:company}=item;
      if(!/^(IN|India)$/i.test(country)||!title||!company||!/^https:\/\//i.test(link))continue;
      if(!/\b(interns?|internships?|apprentice|trainee)\b/i.test(title)&&item.job_employment_type!=='INTERN'&&!item.job_employment_types?.includes('INTERN'))continue;
      if(Date.parse(item.job_offer_expiration_datetime_utc)<Date.now())continue;
      const location=[item.job_location||item.job_city,'India'].filter(Boolean).join(', ').replace(/India, India$/i,'India');
      const options=(item.apply_options||[]).filter(o=>/^https:\/\//i.test(o.apply_link)&&o.apply_link!==link&&o.publisher)
        .map(o=>({url:o.apply_link,name:o.publisher}));
      jobs.set(link,{...details(item.job_description),expires:Date.parse(item.job_offer_expiration_datetime_utc)||null,title,company,url:link,location,remote:item.job_is_remote===true,source:item.job_publisher||'JSearch',options});
    }
    return {status:'ok',jobs:await checkLinks([...jobs.values()]),cursor:data.cursor||null};
  }catch{return {status:'unavailable',jobs:[]}}
};
