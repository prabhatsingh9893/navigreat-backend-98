const { mentorLinkedInProfile } = require('./mentorLinkedIn');

const supported = /^data:image\/(jpeg|png|webp|gif|avif);base64,/i;
const activePhotos = new Map();
const fields = {
    username: 1, college: 1, branch: 1, role: 1, sessionFee: 1,
    averageRating: 1, sessionsCompleted: 1, about: 1, isVerified: 1,
};

async function loadMentorDirectory(User, cards) {
    const apiBase = (process.env.PUBLIC_API_BASE_URL || 'https://navigreat-backend-98.onrender.com/api').replace(/\/$/, '');
    const photoPrefix = cards ? '/mentors/' : apiBase + '/mentors/';
    const mentors = await User.aggregate([
        { $match: { role: 'mentor' } },
        { $project: {
            ...fields,
            ...(cards && { linkedinUrl: 1 }),
            // Keep existing URL images. Convert embedded portraits inside MongoDB.
            image: { $switch: {
                branches: [
                    {
                        case: { $regexMatch: { input: { $ifNull: ['$image', ''] }, regex: supported } },
                        then: { $concat: [photoPrefix, { $toString: '$_id' }, '/photo'] },
                    },
                    {
                        case: { $regexMatch: { input: { $ifNull: ['$image', ''] }, regex: /^data:/i } },
                        then: '',
                    },
                ],
                default: '$image',
            } },
        } },
    ]);
    if (cards) {
        for (const mentor of mentors) mentor.linkedinUrl = mentorLinkedInProfile(mentor);
    }
    return mentors;
}

function loadMentorPhoto(User, id) {
    const current = activePhotos.get(id);
    if (current) return current;

    const pending = User.findOne({ _id: id, role: 'mentor' }).select('image').lean().exec()
        .then(mentor => thumbnail(mentor?.image))
        .finally(() => activePhotos.delete(id));
    activePhotos.set(id, pending);
    return pending;
}

function portrait(image) {
    const match = supported.exec(image);
    if (!match) return null;
    return { type: 'image/' + match[1].toLowerCase(), body: Buffer.from(image.slice(match[0].length), 'base64') };
}

async function thumbnail(image) {
    const original = portrait(image);
    if (!original || original.body.length < 32000 || original.type === 'image/gif') return original;
    try {
        // A missing native image library should not prevent the API from booting.
        const sharp = require('sharp');
        const body = await sharp(original.body, { limitInputPixels: 30000000 })
            .rotate().resize({ width: 720, height: 720, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 81 }).toBuffer();
        return body.length < original.body.length ? { type: 'image/webp', body } : original;
    } catch {
        return original;
    }
}

module.exports = { loadMentorDirectory, loadMentorPhoto, thumbnail };
