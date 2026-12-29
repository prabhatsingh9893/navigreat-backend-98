const express = require('express');
const router = express.Router();
const Session = require('../models/Session');
const verifyToken = require('../middleware/auth'); // 🔒 Import Auth
const { Types } = require('mongoose');
const User = () => require('mongoose').model('User');

const JOIN_EARLY_MS = 10 * 60 * 1000;
const isId = value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);

function zoomInvite(value) {
    if (typeof value !== 'string' || value.length > 500) return '';
    try {
        const url = new URL(value.trim());
        if (url.protocol !== 'https:' || url.port || url.username || url.password ||
            !/^(?:[a-z0-9-]+\.)*zoom\.(?:us|com)$/i.test(url.hostname) ||
            !/^\/j\/\d{9,11}\/?$/.test(url.pathname)) return '';
        const passcode = url.searchParams.get('pwd');
        url.search = '';
        url.hash = '';
        if (passcode) url.searchParams.set('pwd', passcode);
        return url.href;
    } catch {
        return '';
    }
}

function eventSummary(event) {
    const { _id, mentorId, title, startTime, endTime, status, capacity, registrations } = event;
    return { _id, mentorId, title, startTime, endTime, status, capacity,
        confirmed: registrations?.length ?? 0, joinOpensAt: new Date(+startTime - JOIN_EARLY_MS) };
}

const route = handler => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);

function eventId(req, res, next) {
    if (!isId(req.params.id)) return res.status(400).json({ message: 'Invalid event.' });
    next();
}

const eventFilter = id => ({ _id: id, capacity: { $gte: 1 } });

router.get('/event/:id', eventId, route(async (req, res) => {
    const event = await Session.findOne(eventFilter(req.params.id)).select('+registrations').lean();
    if (!event) return res.status(404).json({ message: 'Event not found.' });
    const mentor = await User().findById(event.mentorId).select('username').lean();
    res.set('Cache-Control', 'no-store').json({ ...eventSummary(event), mentorName: mentor?.username });
}));

router.get('/event/:id/registration', verifyToken, eventId, route(async (req, res) => {
    const event = await Session.findOne(eventFilter(req.params.id)).select('+registrations').lean();
    if (!event) return res.status(404).json({ message: 'Event not found.' });
    res.set('Cache-Control', 'no-store').json({
        registered: event.registrations?.some(id => String(id) === req.user.id) ?? false,
        canRegister: req.user.role === 'student',
    });
}));

router.put('/event/:id/registration', verifyToken, eventId, route(async (req, res) => {
    if (req.user.role !== 'student' || !isId(req.user.id)) {
        return res.status(403).json({ message: 'Sign in with a student account to register.' });
    }
    const student = new Types.ObjectId(req.user.id);
    const filter = eventFilter(req.params.id);
    const event = await Session.findOneAndUpdate({
        ...filter, status: 'scheduled', startTime: { $gt: new Date() }, registrations: { $ne: student },
        $expr: { $lt: [{ $size: { $ifNull: ['$registrations', []] } }, '$capacity'] },
    }, { $addToSet: { registrations: student } }, { new: true }).select('+registrations').lean();
    if (event) return res.json({ ...eventSummary(event), registered: true });
    const current = await Session.findOne(filter).select('+registrations').lean();
    if (!current) return res.status(404).json({ message: 'Event not found.' });
    if (current.status !== 'scheduled' || +current.startTime <= Date.now()) {
        return res.status(409).json({ message: 'Registration has closed.' });
    }
    if (current.registrations?.some(id => id.equals(student))) {
        return res.json({ ...eventSummary(current), registered: true });
    }
    res.status(409).json({ message: 'All seats have been reserved.' });
}));

router.delete('/event/:id/registration', verifyToken, eventId, route(async (req, res) => {
    if (req.user.role !== 'student' || !isId(req.user.id)) return res.sendStatus(403);
    const event = await Session.findOneAndUpdate({
        ...eventFilter(req.params.id), status: 'scheduled', startTime: { $gt: new Date() },
    }, { $pull: { registrations: new Types.ObjectId(req.user.id) } }, { new: true }).select('+registrations').lean();
    if (!event) return res.status(409).json({ message: 'Seat changes have closed.' });
    res.json({ ...eventSummary(event), registered: false });
}));

router.get('/event/:id/join', verifyToken, eventId, route(async (req, res) => {
    const event = await Session.findOne(eventFilter(req.params.id)).select('+meetingLink +registrations').lean();
    if (!event || event.status !== 'scheduled') return res.status(404).json({ message: 'Event unavailable.' });
    const ownEvent = req.user.role === 'mentor' && String(event.mentorId) === req.user.id;
    if (!ownEvent) {
        if (req.user.role !== 'student' || !event.registrations?.some(id => String(id) === req.user.id)) {
            return res.status(403).json({ message: 'Reserve a seat first.' });
        }
        const now = Date.now();
        if (now < +event.startTime - JOIN_EARLY_MS || now >= +event.endTime) {
            return res.status(403).json({ message: 'Join opens 10 minutes before the session and closes at its scheduled end.' });
        }
    }
    const meetingLink = zoomInvite(event.meetingLink);
    if (!meetingLink) return res.status(409).json({ message: 'The Zoom invitation is unavailable.' });
    res.set('Cache-Control', 'no-store').json({ meetingLink });
}));

router.delete('/event/:id', verifyToken, eventId, route(async (req, res) => {
    if (req.user.role !== 'mentor' || !isId(req.user.id)) return res.sendStatus(403);
    const event = await Session.findOneAndUpdate({
        ...eventFilter(req.params.id), mentorId: req.user.id, status: 'scheduled', endTime: { $gt: new Date() },
    }, { $set: { status: 'cancelled' } }, { new: true }).select('+registrations').lean();
    if (!event) return res.status(404).json({ message: 'This event cannot be cancelled.' });
    res.json(eventSummary(event));
}));

// ✅ 1. CREATE SESSION (Secured 🔒)
router.post('/', verifyToken, async (req, res) => {
    try {
        const { mentorId, title, startTime, endTime, meetingLink, capacity } = req.body;

        // 🔒 SECURITY CHECK: Ensure user creates session for THEMSELVES
        if (req.user.id !== mentorId) {
            return res.status(403).json({ success: false, message: "Unauthorized: You can only create sessions for yourself" });
        }

        // 🔒 SECURITY CHECK: Ensure user is a Mentor
        if (req.user.role !== 'mentor') {
            return res.status(403).json({ success: false, message: "Unauthorized: Only mentors can create sessions" });
        }

        const start = new Date(startTime);
        const end = new Date(endTime);
        if (typeof title !== 'string' || !title.trim() || title.trim().length > 120 ||
            !Number.isFinite(+start) || !Number.isFinite(+end) || +start <= Date.now() || +end <= +start) {
            return res.status(400).json({ message: 'Enter a title and valid future start and end times.' });
        }
        const managed = meetingLink !== undefined || capacity !== undefined;
        const invite = zoomInvite(meetingLink);
        if (managed && (!invite || !Number.isInteger(capacity) || capacity < 1 || capacity > 300)) {
            return res.status(400).json({ message: 'Use a Zoom participant invitation link and a seat limit between 1 and 300.' });
        }
        if (managed && (+end - +start < 10 * 60000 || +end - +start > 180 * 60000)) {
            return res.status(400).json({ message: 'Choose a session duration between 10 and 180 minutes.' });
        }
        const newSession = new Session({
            mentorId,
            title: title.trim(),
            startTime: start,
            endTime: end,
            ...(managed ? { meetingLink: invite, capacity, registrations: [] } : {}),
        });

        await newSession.save();
        res.json({ success: true, session: eventSummary(newSession) });

    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: "Server Error" });
    }
});

// ✅ 2. GET SESSIONS BY MENTOR ID
router.get('/:mentorId', async (req, res) => {
    try {
        const { mentorId } = req.params;

        // Database se sessions dhundo aur Time ke hisab se sort karo
        const sessions = await Session.find({ mentorId }).select('+registrations').sort({ startTime: 1 }).lean();

        if (!sessions) {
            return res.json({ success: true, sessions: [] });
        }

        res.json({ success: true, sessions: sessions.map(eventSummary) });

    } catch (err) {
        console.error("Error fetching sessions:", err);
        res.status(500).json({ success: false, message: "Server Error" });
    }
});

module.exports = router;
