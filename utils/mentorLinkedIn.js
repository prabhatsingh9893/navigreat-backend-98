// Public profiles matched to their NaviGreat mentor IDs.
const existingProfiles = new Map([
    ['693a9122b6c23dd573da11ac', 'https://www.linkedin.com/in/prabhat-singh-raj-07a920325/'],
    ['6957a958999f7da14b09f7a9', 'https://www.linkedin.com/in/bharat-bijarniya-5aa13a342/'],
    ['6a2408414ffbecfe21546aa0', 'https://www.linkedin.com/in/ajay-kumar-sharma-4a378732a/'],
    ['6a3c1a264ffbecfe21547199', 'https://www.linkedin.com/in/harshpatidar16/'],
]);

function normalizeLinkedInProfile(input) {
    if (typeof input !== 'string') return null;
    const value = input.trim();
    if (!value) return '';
    if (value.length > 300) return null;
    try {
        const url = new URL(value);
        const profile = url.pathname.match(/^\/in\/([a-z0-9-]{3,100})\/?$/i);
        if (url.protocol !== 'https:' || !/^(?:[a-z]{2,3}\.)?linkedin\.com$/i.test(url.hostname) ||
            url.username || url.password || url.port || !profile) return null;
        return `https://www.linkedin.com/in/${profile[1]}/`;
    } catch {
        return null;
    }
}

function mentorLinkedInProfile(mentor) {
    if (mentor.role !== 'mentor') return '';
    // An explicitly cleared field overrides a link added before profile editing was available.
    return normalizeLinkedInProfile(mentor.linkedinUrl ?? existingProfiles.get(String(mentor._id)) ?? '') ?? '';
}

module.exports = { mentorLinkedInProfile, normalizeLinkedInProfile };
