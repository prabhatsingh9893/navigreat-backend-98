const { mentorLinkedInProfile } = require('./mentorLinkedIn');

// Keep the first visible portrait with the list on cold loads. Other images
// can be fetched and cached separately as their cards approach the viewport.
const supported = /^data:image\/(jpeg|png|webp|gif|avif);base64,/i;

async function mentorCards(mentors) {
    return Promise.all(mentors.map(async (record, index) => {
        const mentor = { ...record, linkedinUrl: mentorLinkedInProfile(record) };
        const image = mentor.image;
        if (!supported.test(image)) return mentor;
        if (index === 0) {
            const thumb = await thumbnail(image);
            if (thumb && thumb.body.length < 90000) {
                return { ...mentor, image: 'data:' + thumb.type + ';base64,' + thumb.body.toString('base64') };
            }
        }
        return { ...mentor, image: '/mentors/' + mentor._id + '/photo' };
    }));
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

module.exports = { mentorCards, thumbnail };
