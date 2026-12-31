const pageSize = 20;

function conversationStages(ids, users) {
    const incoming = { $in: ['$receiver', ids] };
    const isReply = { $and: [{ $not: ['$incoming'] }, { $gt: ['$receivedSoFar', 0] }] };
    return [
        { $match: { $or: [{ receiver: { $in: ids } }, { sender: { $in: ids } }] } },
        { $project: {
            timestamp: 1,
            incoming,
            thread: {
                mentor: { $cond: [incoming, '$receiver', '$sender'] },
                student: { $cond: [incoming, '$sender', '$receiver'] },
            },
        } },
        { $setWindowFields: {
            partitionBy: '$thread',
            sortBy: { timestamp: 1, _id: 1 },
            output: { receivedSoFar: {
                $sum: { $cond: ['$incoming', 1, 0] },
                window: { documents: ['unbounded', 'current'] },
            } },
        } },
        { $group: {
            _id: '$thread',
            received: { $sum: { $cond: ['$incoming', 1, 0] } },
            replies: { $sum: { $cond: [isReply, 1, 0] } },
            lastReceived: { $max: { $cond: ['$incoming', { at: '$timestamp', id: '$_id' }, null] } },
            lastReply: { $max: { $cond: [isReply, { at: '$timestamp', id: '$_id' }, null] } },
        } },
        { $match: { received: { $gt: 0 } } },
        { $lookup: {
            from: users,
            localField: '_id.student',
            foreignField: '_id',
            pipeline: [{ $match: { role: 'student' } }, { $project: { username: 1 } }],
            as: 'student',
        } },
        { $unwind: '$student' },
        { $set: { awaitingReply: { $gt: ['$lastReceived', '$lastReply'] } } },
    ];
}

async function mentorActivity({ User, Message, Booking }, page, mentorId) {
    const skip = (page - 1) * pageSize;
    const mentors = await User.find({ role: 'mentor', ...(mentorId && { _id: mentorId }) })
        .select('username').sort({ username: 1, _id: 1 })
        .skip(mentorId ? 0 : skip).limit(mentorId ? 1 : pageSize + 1).lean();
    const hasMore = mentors.length > pageSize;
    if (hasMore) mentors.pop();
    if (!mentors.length) return mentorId ? null : { mentors, hasMore };
    const ids = mentors.map(mentor => mentor._id);
    const stages = conversationStages(ids, User.collection.name);

    if (mentorId) {
        const students = await Message.aggregate([...stages,
            { $sort: { 'lastReceived.at': -1, '_id.student': 1 } },
            { $skip: skip },
            { $limit: pageSize + 1 },
            { $project: {
                _id: 0, student: 1, received: 1, replies: 1, awaitingReply: 1,
                lastReceivedAt: '$lastReceived.at', lastReplyAt: '$lastReply.at',
            } },
        ]);
        const hasMore = students.length > pageSize;
        if (hasMore) students.pop();
        return { mentor: mentors[0], students, hasMore };
    }

    const [conversations, bookings] = await Promise.all([
        Message.aggregate([...stages, { $group: {
            _id: '$_id.mentor',
            received: { $sum: '$received' },
            replies: { $sum: '$replies' },
            studentCount: { $sum: 1 },
            awaitingReply: { $sum: { $cond: ['$awaitingReply', 1, 0] } },
            lastReceivedAt: { $max: '$lastReceived.at' },
        } }]),
        Booking.aggregate([
            { $match: { mentorId: { $in: ids }, studentId: { $type: 'objectId' } } },
            { $group: {
                _id: '$mentorId',
                bookingRequests: { $sum: 1 },
                pendingBookings: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
            } },
        ]),
    ]);
    const activityByMentor = new Map(conversations.map(({ _id, ...activity }) => [String(_id), activity]));
    const bookingsByMentor = new Map(bookings.map(({ _id, ...activity }) => [String(_id), activity]));
    return { mentors: mentors.map(mentor => ({
        ...mentor, received: 0, replies: 0, studentCount: 0, awaitingReply: 0,
        lastReceivedAt: null, bookingRequests: 0, pendingBookings: 0,
        ...activityByMentor.get(String(mentor._id)),
        ...bookingsByMentor.get(String(mentor._id)),
    })), hasMore };
}

module.exports = mentorActivity;
