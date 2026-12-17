const mongoose = require('mongoose');
const crypto = require('node:crypto');
const multer = require('multer');
const upload = multer({ limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 1, fieldSize: 100 } }).single('card');
const record = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    room: { type: String, required: true },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], required: true },
    joined: { type: Boolean, default: false },
    proof: { type: Buffer, select: false },
    expires: { type: Date, expires: 0 },
    reason: String
}, { timestamps: true });
record.index({ user: 1, room: 1 }, { unique: true });
const CollegeId = mongoose.model('CollegeId', record);
const reasons = ['Image unclear', 'College does not match', 'Name does not match', 'ID expired or invalid'];
const approved = { status: 'approved', joined: true };

function key() {
    return crypto.hkdfSync('sha256', Buffer.from(process.env.JWT_SECRET), '', 'college-id-v1', 32);
}
function seal(image, context) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
    cipher.setAAD(Buffer.from(context));
    const bytes = Buffer.concat([cipher.update(image), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), bytes]);
}
function open(row) {
    const data = row.proof;
    const cipher = crypto.createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
    cipher.setAuthTag(data.subarray(12, 28));
    cipher.setAAD(Buffer.from(row.user + ':' + row.room));
    return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('base64');
}
function register(router, { rooms, route, check, validId }) {
    const reviewer = req => req.me.role === 'admin' && req.user.passwordLogin === true;
    const admin = (req,res,next) => reviewer(req) ? next() :
        res.status(403).json({ message:'Sign in with your administrator password to review IDs.' });
    router.get('/rooms', route(async req => {
        const [counts, mine] = await Promise.all([
            CollegeId.aggregate([{ $match:approved }, { $group:{ _id:'$room', count:{$sum:1} } }]),
            CollegeId.find({ user:req.me._id }).lean()
        ]);
        return { admin:req.me.role === 'admin', rooms:rooms.map(name => {
            const item = mine.find(r => r.room === name && (!r.expires || r.expires > new Date()));
            return { name, count:counts.find(c=>c._id===name)?.count || 0,
                joined:!!item?.joined, status:item?.status || 'unverified', reason:item?.reason };
        }) };
    }));
    router.put('/rooms', route(async ({ me, body }) => {
        const { room, join } = body;
        check(rooms.includes(room) && typeof join === 'boolean', 'Choose a college.');
        check(await CollegeId.findOneAndUpdate({ user:me._id, room, status:'approved' }, { joined:join }),
            'Verify your college ID first.',403);
    }));
    router.post('/ids', (req,res,next) => upload(req,res,err => err ?
        res.status(400).json({ message:'Upload one JPEG or PNG up to 3 MB.' }) : next()), route(async ({ me, body, file }) => {
        const room = body?.room;
        check(rooms.includes(room) && file, 'Select a college and ID photo.');
        let image;
        try {
            const pipeline = require('sharp')(file.buffer, { limitInputPixels:25000000 });
            const meta = await pipeline.metadata();
            if (!['jpeg','png'].includes(meta.format) || meta.pages > 1) throw Error();
            image = await pipeline.rotate().resize(1500,1500,{fit:'inside',withoutEnlargement:true}).jpeg({quality:85}).toBuffer();
        } catch {
            check(false, 'Use a readable JPEG or PNG up to 25 megapixels.');
        }
        const user = me._id;
        const proof = seal(image, user + ':' + room);
        const expires = new Date(Date.now() + 7 * 86400000);
        try {
            await CollegeId.updateOne({ user, room, $or:[{status:'rejected'}, {expires:{$lte:new Date()}}] },
                { $set:{ status:'pending', joined:false, proof, expires }, $unset:{reason:1} }, { upsert:true });
        } catch (e) {
            check(e.code !== 11000, 'Already submitted. Refresh your status.',409);
            throw e;
        }
    }));
    router.delete('/ids', route(async ({ me, body }) => {
        check(rooms.includes(body.room), 'Choose a college.');
        check(await CollegeId.findOneAndDelete({ user:me._id, room:body.room, status:'pending' }), 'Refresh your status.',409);
    }));
    const pending = () => ({ status:'pending', expires:{$gt:new Date()} });
    router.get('/reviews', admin, route(async ({me}) => ({
        reasons, requests:await CollegeId.find({ ...pending(), user:{$ne:me._id} })
            .sort({updatedAt:1}).limit(50).select('room user updatedAt').populate('user','username').lean()
    })));
    router.get('/reviews/:id', admin, route(async ({me,params}) => {
        validId(params.id);
        const row = await CollegeId.findOne({ ...pending(), _id:params.id, user:{$ne:me._id} }).select('+proof');
        check(row, 'No pending request.',404);
        return { image:open(row), version:row.updatedAt };
    }));
    router.post('/reviews/:id', admin, route(async ({me,params,body}) => {
        validId(params.id);
        const {status, reason, version} = body;
        check(status === 'approved' || (status === 'rejected' && reasons.includes(reason)), 'Choose a decision and rejection reason.');
        check(typeof version === 'string' && Number.isFinite(Date.parse(version)), 'Review this photo first.');
        const changed = await CollegeId.findOneAndUpdate({ ...pending(), _id:params.id, user:{$ne:me._id}, updatedAt:new Date(version) },
            { $set:{status, reason:status === 'rejected' ? reason : ''}, $unset:{proof:1,expires:1} });
        check(changed, 'Request changed. Refresh the queue.',409);
    }));
}
module.exports = { register, isMember:(user,room) => CollegeId.exists({user,room,...approved}) };
