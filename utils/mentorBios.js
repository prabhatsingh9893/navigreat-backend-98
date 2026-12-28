// Editorial updates for existing public profiles. A mentor's later edits take precedence.
const bios = new Map([
    ['6950d1bf1dd6738a21f20004', {
        previous: 'I am ready to mentor students.',
        text: 'Anand Prakash Patel studies Electronics and Communication Engineering at MANIT Bhopal and is involved with the National Cadet Corps. Ask him about what ECE looks like on campus, balancing coursework with extracurriculars, and how to choose a first project that fits your interests.',
    }],
    ['6a45e53bca8cf5f39de9704d', {
        previous: "I'm Soumya Verma, an Architect and Environmental Planner currently working as a JRF at the AMRUT Centre, MNIT Jaipur. My master's research focused on bio-coal as a sustainable alternative to traditional coal, and I have worked on a UNICEF-supported planning studio in climate-resilient planning. I specialize in QGIS, spatial analysis, report writing, research, and data collection. I can guide students in secondary data collection, open-source mapping, QGIS applications, report writing, and research as well.",
        text: 'Soumya Verma is an architect and environmental planner with a background at SPA Bhopal and research experience at the AMRUT Centre, MNIT Jaipur. Her work includes research on bio-coal and a UNICEF-supported studio on climate-resilient planning. Ask her for guidance on QGIS, open-source mapping, spatial analysis, secondary data collection, or writing a planning report.',
    }],
    ['693c5aa09fc6bc2330ed33e1', {
        previous: '',
        text: 'Atharva Karule studies Materials and Metallurgical Engineering at MANIT Bhopal and is involved with ISTE SC MANIT. He also builds small web projects with HTML, CSS, and JavaScript. Ask him what his branch covers, how technical clubs fit into college life, or how to start coding alongside a core engineering degree.',
    }],
    ['693a9122b6c23dd573da11ac', {
        previous: ['my name is prabhat singh raj student of manit bhopal', 'Prabhat Singh Raj studies Electrical Engineering at MANIT Bhopal and founded NaviGreat. He builds the platform alongside college to help students get practical guidance from seniors. Ask him about choosing an engineering branch, balancing technical projects with classes, or planning your first internship search.'],
        text: 'Prabhat Singh Raj is a pre-final-year Electrical Engineering student at MANIT Bhopal and the founder of NaviGreat. His experience spans railway industrial training and full-stack development, with interests in power systems and controls.\n\nAsk Prabhat about choosing an engineering branch, finding industrial training, or building software projects alongside a core engineering degree.',
    }],
    ['6957a958999f7da14b09f7a9', {
        previous: 'Urbanist/ Transportation expertise.',
        text: 'Bharat Bijarniya studies Planning at MANIT Bhopal, with interests in urban and transportation planning. His experience includes research and planning assignments with MNIT Jaipur, SPA Bhopal and Rewa Municipal Corporation.\n\nAsk Bharat what B.Plan coursework and studio projects involve, how to build a planning portfolio, or how to look for urban and transport planning internships.',
    }],
    ['6a2408414ffbecfe21546aa0', {
        previous: 'Civil Engineering/Highway engineering expertise',
        text: 'Ajay Sharma studies Civil Engineering at MANIT Bhopal, with an interest in highway engineering. He completed a summer research internship at MNIT Jaipur focused on construction materials and sustainable infrastructure.\n\nAsk Ajay how to choose a civil engineering project, get started with highway engineering, or prepare for a summer research internship.',
    }],
    ['6a3c1a264ffbecfe21547199', {
        previous: '',
        text: 'Harsh Patidar studies Chemical Engineering at MANIT Bhopal. During industrial training at IndianOil’s Panipat Refinery and Petrochemical Complex, he gained exposure to the purified terephthalic acid plant and how chemical engineering concepts apply in large-scale operations.\n\nAsk Harsh about core chemical engineering subjects, preparing for plant training, or looking for a first industrial internship.',
    }],
    ['6a34ed864ffbecfe21546c66', {
        previous: '',
        text: 'Neelesh Gupta is a machine learning researcher and AI/ML content writer from NIT Kurukshetra. His experience includes ML research at SapientPriors, an internship at OpenNLP Labs, and research internship experience at IIT Roorkee. Ask him how to get started with applied ML, approach your first research project, or prepare for a research internship.',
    }],
    ['6a357c2f4ffbecfe21546cb2', {
        previous: '',
        text: 'Shivam Pratap Raj is a software development engineer at Carelon Global Solutions India, with an Information Technology background from NIT Kurukshetra and an interest in backend and AI engineering. Ask him how to pick a backend project, build an API you can explain in an interview, or prepare for software development roles alongside AI coursework.',
    }],
]);

function publicMentorBio(mentor) {
    const current = mentor.about ?? '';
    const editorial = mentor.role === 'mentor' ? bios.get(String(mentor._id)) : undefined;
    if (!editorial || typeof current !== 'string') return current;
    return [editorial.previous].flat().includes(current.trim()) ? editorial.text : current;
}

module.exports = { publicMentorBio };
