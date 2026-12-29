// Public profiles matched to their NaviGreat mentor IDs.
const existingProfiles = new Map([
    ['693a9122b6c23dd573da11ac', 'https://www.linkedin.com/in/prabhat-singh-raj-07a920325/'],
    ['693c5aa09fc6bc2330ed33e1', 'https://www.linkedin.com/in/atharva-karule-b0804b280/'],
    ['6950d1bf1dd6738a21f20004', 'https://www.linkedin.com/in/anandprakashpatel/'],
    ['6957a958999f7da14b09f7a9', 'https://www.linkedin.com/in/bharat-bijarniya-5aa13a342/'],
    ['6a2408414ffbecfe21546aa0', 'https://www.linkedin.com/in/ajay-kumar-sharma-4a378732a/'],
    ['6a34ed864ffbecfe21546c66', 'https://www.linkedin.com/in/neelesh-gupta-92b2bb2b5/'],
    ['6a357c2f4ffbecfe21546cb2', 'https://www.linkedin.com/in/shivam-pratap-raj-99280826b/'],
    ['6a3c1a264ffbecfe21547199', 'https://www.linkedin.com/in/harshpatidar16/'],
    ['6a3ce6684ffbecfe215471ef', 'https://www.linkedin.com/in/asmit-kumar-meena-9667a8362/'],
    ['6a3d18984ffbecfe215471fd', 'https://www.linkedin.com/in/rishabh-bundela-2078b6324/'],
    ['6a3d3e1a4ffbecfe2154720d', 'https://www.linkedin.com/in/sumit-khoji-862b34333/'],
    ['6a45e53bca8cf5f39de9704d', 'https://www.linkedin.com/in/soumya-verma-895a51161/'],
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
