const express = require('express');
const mongoose = require('mongoose');
const { FREE_USES, creditBalance, saveTrialEntry, validRequestId } = require('../utils/freeTrial');
const { purchasedCredits, testCheckoutEnabled } = require('../utils/creditPacks');

const schema = new mongoose.Schema({
    owner: { type: mongoose.Schema.Types.ObjectId, required: true },
    slot: { type: Number, required: true },
    requestId: { type: String, required: true },
    report: { type: mongoose.Schema.Types.Mixed, required: true },
}, { timestamps: true });
schema.index({ owner: 1, slot: 1 }, { unique: true });
schema.index({ owner: 1, requestId: 1 }, { unique: true });
const ResumeReport = mongoose.model('ResumeReport', schema);
const router = express.Router();

function summary(input) {
    const label = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
    const list = (value, limit) => Array.isArray(value)
        ? [...new Set(value.slice(0, limit).map(item => label(item, 35)).filter(Boolean))] : [];
    const skills = list(input?.skills, 20);
    const role = label(input?.role, 80);
    if (!skills.length || !role) return null;
    return {
        role,
        skills,
        gaps: list(input.gaps, 10).filter(skill => !skills.includes(skill)),
        openings: Array.isArray(input.openings) ? input.openings.slice(0, 5).map(item => ({
            title: label(item?.title, 120),
            company: label(item?.company, 80),
            location: label(item?.location, 80),
            hits: list(item?.hits, 8),
            gaps: list(item?.gaps, 8),
        })).filter(item => item.title) : [],
    };
}

function toResult(doc) {
    return { id: doc.id, createdAt: doc.createdAt, ...doc.report };
}

router.get('/', async (req, res) => {
    try {
        const records = await ResumeReport.find({ owner: req.user.id }).sort({ slot: 1 });
        const paid = await purchasedCredits(req.user.id, 'resume-report');
        res.json({ limit: FREE_USES, ...creditBalance(records.length, paid), checkoutAvailable: testCheckoutEnabled(), reports: records.map(toResult) });
    } catch {
        res.status(503).json({ message: 'Saved reports are temporarily unavailable.' });
    }
});

router.post('/', async (req, res) => {
    const { requestId, summary: input } = req.body || {};
    if (!validRequestId(requestId)) return res.status(400).json({ message: 'Invalid report request.' });
    const report = summary(input);
    if (!report) return res.status(400).json({ message: 'Add recognizable skills to generate a report.' });
    try {
        const owner = { owner: req.user.id };
        const paid = await purchasedCredits(req.user.id, 'resume-report');
        const { document, replay } = await saveTrialEntry(ResumeReport, owner, 'slot', 'requestId', requestId, { report }, paid);
        const balance = creditBalance(await ResumeReport.countDocuments(owner), paid);
        if (!document) return res.status(403).json({ code: 'TRIAL_EXHAUSTED', ...balance, message: 'No report credits available.' });
        res.status(replay ? 200 : 201).json({ ...balance, report: toResult(document) });
    } catch {
        res.status(503).json({ message: 'Could not save the report. Please retry.' });
    }
});

module.exports = router;
