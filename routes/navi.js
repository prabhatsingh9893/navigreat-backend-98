const router = require('express').Router();
const User = require('mongoose').model('User');
const model = 'gemini-3.5-flash-lite';
const prompts = [
  [/buddy|buddies|study partner|साथी/, 'Find Your Buddy mein goal aur availability choose karke profile publish karo. Phir request bhejo. Accept hone par Message option milega.', 'Find a buddy', '/buddies'],
  [/anonymous|ask seniors|गुमनाम/, 'Ask Seniors mein topic select karke question post karo. Doosre users ko naam nahi dikhega. Identifying details share mat karna.', 'Ask seniors', '/ask-seniors'],
  [/college id|communit|college group|कॉलेज आईडी/, 'Campus mein apna college chuno. ID verification ke liye number aur QR code cover karo. Admin approval ke baad Join group dabao. ID chat mein mat bhejna.', 'College communities', '/campus'],
  [/password|login|log in|sign in|पासवर्ड/, 'Sign in page par apna account kholo. Password yaad nahi hai toh Forgot password use karo. OTP ya password kabhi chat mein share mat karo.', 'Sign in', '/login'],
  [/become a mentor|mentor banna|mentor banu/, 'Mentor application mein college, branch aur experience add karo. Team profile review karegi.', 'Apply as mentor', '/become-mentor']
];
const guides = [
  [/internship|इंटर्न/, 'Ek role chuno aur 5 openings ki common skills likho. Is week ek small project banao, README aur demo add karo. Resume mein apna contribution batao. Phir 5 relevant applications bhejo aur feedback track karo.'],
  [/cse|ece|branch|college|कॉलेज|ब्रांच/, 'Branch choose karne se pehle dono ke first-year subjects dekho. CSE ke liye ek small coding project aur ECE ke liye circuit simulator try karo. Fees, commute aur branch-wise outcomes official sources se compare karo.'],
  [/dsa|coding|programming|कोडिंग/, 'Ek language se start karo. Pehle loops aur functions, phir arrays, strings aur hash maps. Roz ek problem solve karo aur next day bina notes ke repeat karo.'],
  [/career|roadmap|करियर|career path/, 'Apne do favourite subjects likho. Har subject se related ek role chuno aur uska ek mini project try karo. Jo kaam interesting laga us par mentor se feedback lo.']
];
const reply = (text,label,path) => ({text,links:path ? [{label,path}] : [],source:'NaviGreat'});
let date = '', used = 0, cooldown = 0;
function available() {
  const today = new Date().toISOString().slice(0,10);
  if (today !== date) { date = today; used = 0; }
  return !!process.env.GEMINI_API_KEY && used < 20 && Date.now() >= cooldown;
}
router.use((req,res,next) => {
  res.set('Cache-Control','no-store');
  next();
});
router.get('/', (req,res) => res.json({available:available()}));
async function mentors(q) {
  const terms = q.split(/[^a-z0-9]+/).filter(t => t.length > 2 && !['find','mentor','mentors','show','mujhe','chahiye','for','from','search'].includes(t));
  const people = await User.find({role:'mentor',isVerified:true}).select('username branch college').limit(500).lean();
  const ranked = people.map(p => {
    const label = [p.username,p.branch,p.college].filter(Boolean).join(' · ');
    return {label,path:'/mentor/'+p._id,score:terms.filter(t=>label.toLowerCase().includes(t)).length};
  }).sort((a,b)=>b.score-a.score);
  const matches = ranked.filter(p=>!terms.length || p.score).slice(0,3);
  return {source:'NaviGreat',text:matches.length ? 'Verified mentors ki profiles dekho. Branch ya college ke saath bhi search kar sakte ho.' : 'Matching profile nahi mili. Mentor directory mein aur options dekho.',
    links:[...matches,{label:'All mentors',path:'/mentors'}]};
}
const sensitive = /@|\d(?:[\s-]*\d){7}|password|otp|api[\s_-]*key|college id|aadhaar|पासवर्ड/i;
async function generate(messages) {
  used++;
  const result = await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{
    method:'POST',signal:AbortSignal.timeout(12000),
    headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},
    body:JSON.stringify({
      systemInstruction:{parts:[{text:'You are Navi AI, NaviGreat’s student guide. Answer only college, study, career, internship and mentorship questions. Match English, Hindi or Hinglish. Use plain text, under 120 words with practical steps. Never invent cutoffs, fees, mentors or current facts. Ask one clarification when needed. Do not request private data or claim to perform actions.'}]},
      contents:messages.map((text,i)=>({role:i%2?'model':'user',parts:[{text}]})),
      generationConfig:{maxOutputTokens:650}
    })
  });
  if (!result.ok) throw Error();
  const json = await result.json();
  const text = json.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text).join('').trim();
  if (!text) throw Error();
  return {source:'Gemini',text};
}
router.post('/',async (req,res)=>{
  const {message,history=[],gemini} = req.body || {};
  if (typeof message !== 'string' || !message.trim() || message.length>600) return res.status(400).json({error:'Enter 1–600 characters.'});
  const q = message.toLowerCase().trim();
  const faq = prompts.find(([pattern])=>pattern.test(q));
  if (faq) return res.json(reply(...faq.slice(1)));
  if (sensitive.test(q)) return res.json(reply('Please remove personal information and ask again.'));
  if (/mentor|मेंटर/.test(q)) {
    try { return res.json(await mentors(q)); }
    catch { return res.json(reply('Open the directory to find a mentor.','Find mentors','/mentors')); }
  }
  if (gemini === true && req.body.adultInIndia === true && available()) {
    const context = Array.isArray(history) && history.length<=6 && history.length%2===0 &&
      history.every(x=>typeof x==='string' && x.length<=2500 && !sensitive.test(x)) ? history : [];
    try { return res.json(await generate([...context,message])); }
    catch { cooldown = Date.now()+60000; }
  }
  const guide = guides.find(([pattern])=>pattern.test(q));
  res.json({...reply(guide?.[1] || 'Main abhi mentors, college groups, branch selection, coding aur internships mein help kar sakta hoon. Try “CSE mentor” ya “Internship kaise milegi?”'), unavailable:gemini===true});
});
module.exports = router;
