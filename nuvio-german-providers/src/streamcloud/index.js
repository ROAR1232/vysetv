import { getText, getJson, postJson, provider } from '../../shared/http.js';
import { getMeta } from '../../shared/tmdb.js';
import { resolveAll } from '../../shared/extractors/index.js';

// Streamcloud.date is a thin wrapper around the devideosrc.co embed API, keyed
// by IMDb id. Movies expose an inline token consumed by POST /api/embed-links;
// series pages carry a data-resolve-token consumed by GET /api/resolve. Both
// return { sources: [{ url, ... }] } pointing at hoster embeds.
const DV = 'https://devideosrc.co';
const REF = 'https://streamcloud.date/';

async function sources(imdb, mediaType, season, episode) {
    if (mediaType === 'tv') {
        const page = `${DV}/serial/${imdb}/${season}/${episode}`;
        const html = await getText(page, { headers: { Referer: REF } });
        const tok = (html.match(/data-resolve-token="([^"]+)"/) || [])[1];
        if (!tok) return [];
        const d = await getJson(`${DV}/api/resolve?id=${imdb}&type=tv&season=${season}&episode=${episode}&token=${encodeURIComponent(tok)}`, { headers: { Referer: page } });
        return d.sources || [];
    }
    const page = `${DV}/movie/${imdb}`;
    const html = await getText(page, { headers: { Referer: REF } });
    const tok = (html.match(/token:\s*"([^"]+)"/) || [])[1];
    if (!tok) return [];
    const d = await postJson(`${DV}/api/embed-links`, { type: 'movie', id: imdb, token: tok }, { headers: { Referer: page, Origin: DV } });
    return d.sources || [];
}

async function getStreams(tmdbId, mediaType, season, episode) {
    try {
        const meta = await getMeta(tmdbId, mediaType);
        if (!meta.imdbId) return [];
        const src = await sources(meta.imdbId, mediaType, season, episode);
        const links = src.map(s => s.url).filter(Boolean);
        const resolved = await resolveAll(links, DV + '/');
        return resolved.map(s => ({
            name: 'Streamcloud',
            title: `${s.host} · Deutsch${s.quality !== 'auto' ? ' · ' + s.quality : ''}`,
            url: s.url,
            quality: s.quality,
            headers: s.headers
        }));
    } catch (e) { console.error(`[Streamcloud] ${e.message}`); }
    return [];
}

module.exports = provider(getStreams);
