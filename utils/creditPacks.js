const mongoose = require('mongoose');

const packs = new Map([
    ['resume-report', { label: '10 detailed reports', credits: 10, amountPaise: 4900, currency: 'INR' }],
    ['mentor-message', { label: '10 mentor messages', credits: 10, amountPaise: 2900, currency: 'INR' }],
]);

function testCheckoutEnabled() {
    return process.env.CREDIT_CHECKOUT_MODE === 'local-test' &&
        process.env.NODE_ENV !== 'production' && process.env.RENDER !== 'true' &&
        /^mongodb:\/\/(?:127\.0\.0\.1|localhost):\d+\/navigreat_(?:auth|credit)_test(?:\?|$)/.test(process.env.MONGO_URI || '');
}

const schema = new mongoose.Schema({
    owner: { type: mongoose.Schema.Types.ObjectId, required: true },
    requestId: { type: String, required: true },
    feature: { type: String, required: true },
    credits: { type: Number, required: true },
    amountPaise: { type: Number, required: true },
    currency: { type: String, required: true },
    status: { type: String, enum: ['pending', 'paid', 'failed', 'cancelled'], default: 'pending' },
    mode: { type: String, enum: ['local-test'], required: true },
}, { timestamps: true });
schema.index({ owner: 1, requestId: 1 }, { unique: true });
schema.index({ owner: 1, feature: 1, mode: 1, status: 1 });
const CreditOrder = mongoose.model('CreditOrder', schema);

async function purchasedCredits(owner, feature) {
    if (!testCheckoutEnabled()) return 0;
    const [total] = await CreditOrder.aggregate([
        { $match: { owner: new mongoose.Types.ObjectId(owner), feature, status: 'paid', mode: 'local-test' } },
        { $group: { _id: null, credits: { $sum: '$credits' } } },
    ]);
    return total?.credits ?? 0;
}

module.exports = { packs, testCheckoutEnabled, CreditOrder, purchasedCredits };
