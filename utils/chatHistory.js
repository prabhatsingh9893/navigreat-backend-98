// A timestamp alone cannot distinguish messages sent in the same millisecond.
async function chatHistory(Message, me, peer, query) {
    const { before, limit } = query;
    const filter = { $or: [{ sender: me, receiver: peer }, { sender: peer, receiver: me }] };
    if (before !== undefined) {
        const match = typeof before === 'string' && /^(\d{1,15}):([a-f\d]{24})$/i.exec(before);
        if (!match) return null;
        const timestamp = new Date(Number(match[1]));
        filter.$and = [{ $or: [
            { timestamp: { $lt: timestamp } },
            { timestamp, _id: { $lt: match[2] } }
        ] }];
    }
    // Older clients without pagination still expect the entire thread.
    const size = limit === undefined && !before ? 0 : Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 30));
    const rows = await Message.find(filter).sort({ timestamp: -1, _id: -1 }).limit(size ? size + 1 : 0).lean();
    const more = size > 0 && rows.length > size;
    if (more) rows.pop();
    const messages = rows.reverse();
    if (!before && messages.length) {
        const newest = messages.at(-1);
        await Message.updateMany({ sender: peer, receiver: me, read: false,
            $or: [{ timestamp: { $lt: newest.timestamp } }, { timestamp: newest.timestamp, _id: { $lte: newest._id } }]
        }, { $set: { read: true } });
        for (const m of messages) if (String(m.receiver) === String(me)) m.read = true;
    }
    return { messages, nextCursor: more ? messages[0].timestamp.getTime() + ':' + messages[0]._id : null };
}
module.exports = chatHistory;
