import { getJson, provider, absolute } from '../../shared/http.js';
import { getMeta } from '../../shared/tmdb.js';
import { pickBest } from '../../shared/match.js';
import { resolveAll } from '../../shared/extractors/index.js';

const BASE = 'https://movie2k.ch';

// Movie2k is a React SPA backed by a same-origin JSON API. Search lives at
// /data/browse/ (keyword + numeric lang), each hit carries only a Mongo _id;
// /data/watch/?_id= then returns the tmdb blob plus the hoster `streams`.
async function browse(keyword, type) {
    const d = await getJson(`${BASE}/data/browse/?lang=2&keyword=${encodeURIComponent(keyword)}&type=${type}&order_by=views&page=1&limit=30`, { headers: { Referer: BASE + '/' } });
    return d.movies || [];
}

async function getStreams(tmdbId, mediaType, season, episode) {
    try {
        const meta = await getMeta(tmdbId, mediaType);
        const type = mediaType === 'tv' ? 'tvseries' : 'movies';
        let hit = null;
        for (const q of meta.titles) {
            const items = (await browse(q, type)).map(m => {
                // series are catalogued per season: "Show - Staffel N"
                const mt = String(m.title || '').match(/^(.*?)\s*[-–—]\s*Staffel\s*(\d+)\s*$/i);
                return { title: mt ? mt[1] : m.title, year: m.year, s: mt ? +mt[2] : null, _id: m._id };
            });
            const pool = mediaType === 'tv'
                ? items.filter(i => i.s === +season).map(i => ({ title: i.title, _id: i._id }))
                : items.filter(i => i.s == null);
            hit = pickBest(pool, meta);
            if (hit) break;
        }
        if (!hit) return [];
        const w = await getJson(`${BASE}/data/watch/?_id=${hit._id}`, { headers: { Referer: BASE + '/' } });
        let streams = (w.streams || []).filter(s => s.stream && !s.deleted);
        if (mediaType === 'tv') streams = streams.filter(s => +s.e === +episode);
        // Movie2k aggregates hundreds of user-submitted links, most long dead;
        // the alive ones are scattered, so try them all (resolveAll never throws)
        // and only drop exact duplicates.
        const seen = new Set();
        const links = [];
        for (const s of streams) {
            const u = absolute(s.stream, BASE + '/');
            if (!seen.has(u)) { seen.add(u); links.push(u); }
        }
        const resolved = await resolveAll(links, BASE + '/');
        return resolved.map(s => ({
            name: 'Movie2k',
            title: `${s.host} · Deutsch${s.quality !== 'auto' ? ' · ' + s.quality : ''}`,
            url: s.url,
            quality: s.quality,
            headers: s.headers
        }));
    } catch (e) { console.error(`[Movie2k] ${e.message}`); }
    return [];
}

module.exports = provider(getStreams);
