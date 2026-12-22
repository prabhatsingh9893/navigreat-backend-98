const FREE_USES = 3;
const MENTOR_WORD_LIMIT = 200;
const MENTOR_CHARACTER_LIMIT = 3000;
const validRequestId = value => typeof value === 'string' && /^[a-zA-Z0-9-]{10,80}$/.test(value);

// A completed result occupies one indexed slot. Concurrent calls cannot fill the same slot.
async function saveTrialEntry(Model, owner, slotField, requestField, requestId, entry, credits = 0) {
    await Model.init();
    const request = { ...owner, [requestField]: requestId };
    while (true) {
        const previous = await Model.findOne(request);
        if (previous) return { document: previous, replay: true };
        const last = await Model.findOne({ ...owner, [slotField]: { $gte: 1 } }).sort({ [slotField]: -1 }).select(slotField);
        const slot = (last?.[slotField] || 0) + 1;
        if (slot > FREE_USES + credits) {
            const replay = await Model.findOne(request);
            return { document: replay, replay: Boolean(replay) };
        }
        try {
            const document = await Model.create({ ...entry, ...request, [slotField]: slot });
            return { document, replay: false };
        } catch (error) {
            if (error.code !== 11000) throw error;
        }
    }
}

function remainingUses(used) {
    return Math.max(0, FREE_USES - used);
}

function creditBalance(used, purchased) {
    return { remaining: remainingUses(used), paidRemaining: Math.max(0, purchased - Math.max(0, used - FREE_USES)) };
}

module.exports = { FREE_USES, MENTOR_WORD_LIMIT, MENTOR_CHARACTER_LIMIT, validRequestId, saveTrialEntry, creditBalance };
