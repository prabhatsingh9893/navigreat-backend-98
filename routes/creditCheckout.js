const express = require('express');
const mongoose = require('mongoose');
const { FREE_USES, validRequestId } = require('../utils/freeTrial');
const { packs, CreditOrder } = require('../utils/creditPacks');

const router = express.Router();
const features = new Map([
    ['resume-report', ['ResumeReport', 'owner', 'slot']],
    ['mentor-message', ['Message', 'sender', 'mentorTrialSlot']],
]);
function view(order) {
    return {
        id: order.id, feature: order.feature, credits: order.credits,
        amountPaise: order.amountPaise, currency: order.currency, status: order.status, mode: order.mode,
    };
}

router.get('/:feature', async (req, res) => {
    const pack = packs.get(req.params.feature);
    if (!pack) return res.sendStatus(404);
    try {
        const order = await CreditOrder.findOne({
            owner: req.user.id, feature: req.params.feature, mode: 'local-test', status: 'pending',
        }).sort({ createdAt: -1 });
        res.json({ pack, order: order ? view(order) : null });
    } catch {
        res.status(503).json({ message: 'Checkout is temporarily unavailable.' });
    }
});

router.post('/orders', async (req, res) => {
    const { feature, requestId } = req.body || {};
    const pack = packs.get(feature);
    if (!pack || !validRequestId(requestId)) return res.sendStatus(400);
    try {
        await CreditOrder.init();
        const owner = req.user.id;
        const key = { owner, requestId };
        let order = await CreditOrder.findOne(key);
        if (!order) {
            const [model, ownerField, slotField] = features.get(feature);
            const uses = await mongoose.model(model).countDocuments({
                [ownerField]: owner, [slotField]: { $gte: 1, $lte: FREE_USES },
            });
            if (uses < FREE_USES) return res.status(409).json({ message: 'Use your free allowance before buying a pack.' });
            const { credits, amountPaise, currency } = pack;
            try {
                order = await CreditOrder.create({ ...key, feature, credits, amountPaise, currency, mode: 'local-test' });
            } catch (error) {
                if (error.code !== 11000) throw error;
                order = await CreditOrder.findOne(key);
                if (!order) throw error;
            }
        }
        if (order.feature !== feature) return res.sendStatus(409);
        res.json({ order: view(order) });
    } catch {
        res.status(503).json({ message: 'Could not create checkout. Please retry.' });
    }
});

router.post('/orders/:id/simulate', async (req, res) => {
    const { outcome } = req.body || {};
    if (!mongoose.isValidObjectId(req.params.id) || !['paid', 'failed', 'cancelled'].includes(outcome)) return res.sendStatus(400);
    try {
        const key = { _id: req.params.id, owner: req.user.id, mode: 'local-test' };
        // The paid order itself is the credit grant. A repeat cannot grant another pack.
        const order = await CreditOrder.findOneAndUpdate(
            { ...key, status: 'pending' }, { $set: { status: outcome } }, { new: true },
        ) || await CreditOrder.findOne(key);
        if (!order) return res.sendStatus(404);
        res.json({ order: view(order) });
    } catch {
        res.status(503).json({ message: 'Could not confirm the test payment. Please retry.' });
    }
});

module.exports = router;
