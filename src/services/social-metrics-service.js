const REFRESH_INTERVAL = 6 * 60 * 60 * 1000;
const RETRY_INTERVAL = 30 * 60 * 1000;
const SNAPSHOT_LIFETIME = 7 * 24 * 60 * 60 * 1000;
const PROFILE = 'centrodedancasfenix';

function readCount(value) {
    const count = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('Contagem inválida');
    return count;
}

async function requestJson(fetcher, origin, params) {
    const url = new URL(origin);
    url.search = new URLSearchParams(params);
    const response = await fetcher(url, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!response.ok) throw new Error('Resposta inválida');
    return response.json();
}

async function readInstagram(fetcher, token) {
    const response = await requestJson(fetcher, 'https://graph.instagram.com/v27.0/me', {
        fields: 'username,followers_count,media_count',
        access_token: token,
    });
    const profile = response.data?.[0] ?? response;
    if (profile.username?.toLowerCase() !== PROFILE) throw new Error('Perfil inesperado');
    return { followers: readCount(profile.followers_count), posts: readCount(profile.media_count) };
}

async function readYouTube(fetcher, apiKey) {
    const response = await requestJson(fetcher, 'https://www.googleapis.com/youtube/v3/channels', {
        part: 'statistics',
        forHandle: '@' + PROFILE,
        fields: 'items(statistics(subscriberCount,hiddenSubscriberCount,videoCount))',
        key: apiKey,
    });
    const statistics = response.items[0].statistics;
    const videos = readCount(statistics.videoCount);
    return statistics.hiddenSubscriberCount
        ? { videos }
        : { subscribers: readCount(statistics.subscriberCount), videos };
}

function createSocialMetrics({
    instagramAccessToken, youtubeApiKey, fetcher = fetch, now = Date.now, warn = console.warn,
} = {}) {
    const sources = [];
    if (instagramAccessToken) {
        sources.push({ id: 'instagram', read: () => readInstagram(fetcher, instagramAccessToken) });
    }
    if (youtubeApiKey) {
        sources.push({ id: 'youtube', read: () => readYouTube(fetcher, youtubeApiKey) });
    }

    async function refreshSource(source) {
        if (now() - source.checkedAt >= SNAPSHOT_LIFETIME) delete source.counts;
        if (source.running || now() < (source.nextCheck ?? 0)) return;
        source.running = true;
        try {
            source.counts = await source.read();
            source.checkedAt = now();
            source.nextCheck = source.checkedAt + REFRESH_INTERVAL;
            source.failed = false;
        } catch {
            if (!source.failed) warn(`[Redes sociais] Falha ao atualizar ${source.id}. Confira a credencial e a disponibilidade da API.`);
            source.failed = true;
            source.nextCheck = now() + RETRY_INTERVAL;
        } finally {
            source.running = false;
        }
    }

    function refresh() {
        return Promise.all(sources.map(refreshSource));
    }

    function read() {
        const metrics = {};
        for (const source of sources) {
            if (!source.counts || now() - source.checkedAt >= SNAPSHOT_LIFETIME) continue;
            metrics[source.id] = { ...source.counts };
        }
        return metrics;
    }

    function start() {
        if (!sources.length) return;
        void refresh();
        setInterval(refresh, RETRY_INTERVAL).unref();
    }

    return { read, refresh, start };
}

module.exports = { createSocialMetrics };
