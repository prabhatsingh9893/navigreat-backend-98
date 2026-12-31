const maxEntries = 128;
const maxResponseBytes = 128 * 1024;
const cache = new Map();
const inFlight = new Map();

const cacheMiddleware = (duration = 300, keyFor = req => req.originalUrl || req.url) =>
    async (req, res, next) => {
        if (req.method !== 'GET') return next();

        const key = keyFor(req);
        const cached = cache.get(key);
        if (cached && cached.expiresAt > Date.now()) {
            cache.delete(key);
            cache.set(key, cached);
            return res.type('json').send(cached.payload);
        }
        cache.delete(key);

        const existing = inFlight.get(key);
        if (existing) {
            const response = await existing;
            if (res.destroyed) return;
            if (response) return res.status(response.status).json(response.body);
            return next();
        }
        if (inFlight.size >= maxEntries) return next();

        let resolve;
        const pending = new Promise(done => { resolve = done; });
        inFlight.set(key, pending);
        const complete = response => {
            if (inFlight.get(key) === pending) inFlight.delete(key);
            resolve(response);
        };
        res.once('close', () => complete(null));
        res.once('finish', () => complete(null));

        const sendJson = res.json;
        res.json = function (body) {
            if (inFlight.get(key) === pending && res.statusCode === 200 && body?.success) {
                const payload = Buffer.from(JSON.stringify(body));
                if (payload.length <= maxResponseBytes) {
                    if (cache.size >= maxEntries) cache.delete(cache.keys().next().value);
                    cache.set(key, { payload, expiresAt: Date.now() + duration * 1000 });
                }
            }
            complete({ status: res.statusCode, body });
            return sendJson.call(this, body);
        };

        next();
    };

function clearCache(key) {
    if (!key) {
        cache.clear();
        inFlight.clear();
        return;
    }
    cache.delete(key);
    inFlight.delete(key);
    if (key === '/api/mentors') {
        cache.delete('/api/mentors?view=cards');
        inFlight.delete('/api/mentors?view=cards');
    }
}

module.exports = { cacheMiddleware, clearCache };
