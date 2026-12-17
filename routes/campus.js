const express = require('express');
const mongoose = require('mongoose');
const verify = require('../middleware/auth');
const User = mongoose.model('User');
const ref = { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true };
const define = (name, fields) => mongoose.model(name, new mongoose.Schema(fields, { timestamps: true }));
const Buddy = define('CampusBuddy', { user: { ...ref, unique: true }, goal: String, time: String, intro: String });
const Pair = define('CampusPair', { key: { type: String, unique: true }, from: ref, to: ref, accepted: Boolean });
const Member = define('CampusMember', { key: { type: String, unique: true }, user: ref, room: String });
const Post = define('CampusPost', {
    room: { type: String, index: true }, author: ref, body: String, topic: String,
    reports: [mongoose.Schema.Types.ObjectId],
    replies: [{ author: ref, body: String, createdAt: Date }]
});
const rooms = ['MANIT Bhopal', 'NIT Kurukshetra', 'NIT Patna', 'IIT Madras', 'SPA Bhopal', 'RTU Kota'];
const goals = ['Coding', 'GATE', 'Placements', 'Hackathons', 'Spoken English', 'Startups', 'Study partner'];
const times = ['Mornings', 'Afternoons', 'Evenings', 'Weekends', 'Flexible'];
const topics = ['College life', 'Admissions', 'Academics', 'Internships', 'Placements', 'Other'];
const router = express.Router();
const check = (ok, message, status = 400) => {
    if (!ok) throw Object.assign(new Error(message), { campusStatus: status });
};
const clean = (v, max = 700) => {
    check(typeof v === 'string' && v.trim() && v.length <= max, 'Enter valid text up to ' + max + ' characters.');
    return v.trim();
};
const validId = id => check(typeof id === 'string' && /^[a-f0-9]{24}$/.test(id), 'Invalid selection.');
const person = 'username college branch';
const same = (a,b) => String(a) === String(b);
const verified = u => u.role === 'mentor' && u.isVerified === true;
const route = fn => async (req, res, next) => {
    try {
        const result = await fn(req, res);
        if (!res.headersSent) res.json(result || { success: true });
    } catch (e) { next(e); }
};
router.use(verify, async (req, res, next) => {
    try {
        const me = await User.findById(req.user.id).select('role isVerified ' + person).lean();
        check(me, 'Please sign in again.', 401);
        req.me = me;
        res.set('Cache-Control','private, no-store');
        next();
    } catch (e) { next(e); }
});
router.get('/buddies', route(async ({ me }) => {
    const uid = me._id;
    const [profiles, pairs] = await Promise.all([
        Buddy.find().sort({ updatedAt: -1 }).populate('user',person).lean(),
        Pair.find({ $or: [{ from: uid }, { to: uid }] }).lean()
    ]);
    const cards = profiles.filter(p => p.user).map(p => {
        const pair = pairs.find(x => same(x.from,p.user._id) || same(x.to,p.user._id));
        const status = same(p.user._id,uid) ? 'mine' : !pair ? 'open' :
            pair.accepted ? 'accepted' : same(pair.to,uid) ? 'incoming' : 'sent';
        return { user:p.user, intro:p.intro, goal:p.goal, time:p.time, status };
    });
    return { goals, times, cards };
}));
router.put('/buddies', route(async ({ me, body }) => {
    check(goals.includes(body.goal) && times.includes(body.time), 'Choose a goal and availability.');
    await Buddy.updateOne({ user:me._id }, { goal:body.goal, time:body.time, intro:clean(body.intro,200) }, { upsert:true });
}));
router.delete('/buddies', route(async ({ me }) => {
    await Buddy.deleteOne({ user:me._id });
    await Pair.deleteMany({ $or:[{from:me._id},{to:me._id}] });
}));
router.post('/buddies/:id', route(async ({ me, params, body }) => {
    const id = params.id, uid = me._id, key = [String(uid),id].sort().join(':');
    validId(id);
    check(!same(uid,id), 'Choose another member.');
    if (body.action === 'request') {
        check(await Buddy.countDocuments({ user:{ $in:[uid,id] } }) === 2, 'Both users need a buddy profile.');
        await Pair.create({ key, from:uid, to:id, accepted:false });
    } else if (body.action === 'accept') {
        check(await Pair.findOneAndUpdate({ key, to:uid, accepted:false }, { accepted:true }), 'No incoming request.',403);
    } else {
        check(body.action === 'remove', 'Invalid request.');
        await Pair.deleteOne({ key });
    }
}));
const roomKey = (uid,room) => uid + ':' + room;
async function canRead(uid, room) {
    if (room === 'ask') return;
    check(rooms.includes(room) && await Member.exists({key:roomKey(uid,room)}), 'Join this community first.',403);
}
router.get('/rooms', route(async ({ me }) => {
    const [counts, mine] = await Promise.all([
        Member.aggregate([{ $group:{_id:'$room', count:{$sum:1}} }]),
        Member.distinct('room',{user:me._id})
    ]);
    return { rooms:rooms.map(name=>({ name, joined:mine.includes(name), count:counts.find(c=>c._id===name)?.count || 0 })) };
}));
router.put('/rooms', route(async ({ me, body }) => {
    const { room, join } = body;
    check(rooms.includes(room) && typeof join === 'boolean', 'Choose a college.');
    const key = roomKey(me._id,room);
    if (join) await Member.updateOne({ key }, { user:me._id, room }, { upsert:true });
    else await Member.deleteOne({ key });
}));
router.get('/posts', route(async ({ me, query }) => {
    const room = query.room;
    await canRead(me._id,room);
    const posts = await Post.find({ room, reports:{$ne:me._id} }).sort({createdAt:-1}).limit(100)
        .populate('author','username').populate('replies.author','username').lean();
    return { topics, canAnswer:verified(me), posts:posts.map(p=>({
        id:p._id, body:p.body, topic:p.topic, date:p.createdAt,
        mine:same(p.author?._id,me._id),
        name:room === 'ask' ? 'Anonymous' : p.author?.username || 'Member',
        replies:p.replies.map(r=>({name:r.author?.username || 'Member', body:r.body, date:r.createdAt}))
    })) };
}));
router.post('/posts', route(async ({ me, body }) => {
    const room = body.room;
    await canRead(me._id,room);
    if (room === 'ask') check(topics.includes(body.topic),'Choose a topic.');
    await Post.create({ room, author:me._id, body:clean(body.body), topic:room === 'ask' ? body.topic : undefined });
}));
router.post('/posts/:id', route(async ({ me, params, body }) => {
    validId(params.id);
    const post = await Post.findById(params.id).select('room author').lean();
    check(post, 'Post no longer available.',404);
    await canRead(me._id,post.room);
    if (body.action === 'delete') {
        check(same(post.author,me._id) || me.role === 'admin','Only the author or a moderator can remove this post.',403);
        await Post.deleteOne({_id:post._id});
    } else if (body.action === 'report') {
        await Post.updateOne({_id:post._id},{$addToSet:{reports:me._id}});
    } else {
        check(body.action === 'reply','Invalid action.');
        if (post.room === 'ask') check(verified(me) && !same(me._id,post.author),'Only another verified mentor can answer.',403);
        const reply = {author:me._id,body:clean(body.body),createdAt:new Date()};
        await Post.updateOne({_id:post._id},{$push:{replies:reply}});
    }
}));
router.use((err,req,res,next)=>{
    if (err.code === 11000) return res.status(409).json({message:'Already requested. Refresh to view the latest status.'});
    res.status(err.campusStatus || 500).json({message:err.campusStatus ? err.message : 'Could not load campus data. Try again.'});
});
module.exports = router;
