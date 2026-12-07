import { getJson, provider } from '../../shared/http.js';
import { getMeta } from '../../shared/tmdb.js';
import { pickBest } from '../../shared/match.js';

const BASE = 'https://filmfrei24.com';
const API = `${BASE}/beta/api.php`;
const HEADERS = { Referer: `${BASE}/` };

// The site was rebuilt as a SPA backed by a JSON API. The catalog is no longer inlined
// into the homepage; it is served by ?q=catalog&part=core as {films:[...], series:[...]}.
// Entry ids are title slugs ("TheDarkKnight"), not TMDB ids, so entries are matched by
// title + year. Items flagged `soon` ("Bald verfügbar" / "Wird gerade aktualisiert")
// have no playable source yet and are skipped.
let catalogCache = null;
async function catalog() {
    if (!catalogCache) {
        const d = await getJson(`${API}?q=catalog&part=core`, HEADERS);
        catalogCache = { films: d.films || [], series: d.series || [] };
    }
    return catalogCache;
}

async function getStreams(tmdbId, mediaType, season, episode) {
    try {
        const tv = mediaType === 'tv';
        if (tv && (season == null || episode == null)) return [];
        const meta = await getMeta(tmdbId, mediaType);
        const pool = (tv ? (await catalog()).series : (await catalog()).films).filter(i => !i.soon);
        const hit = pickBest(pool, meta);
        if (!hit) return [];

        const query = tv
            ? `q=play&type=s&id=${encodeURIComponent(hit.id)}&season=${season}&ep=${episode}`
            : `q=play&type=f&id=${encodeURIComponent(hit.id)}`;
        const play = await getJson(`${API}?${query}`, HEADERS);
        const url = play && play.src;
        if (!play || !play.ok || !url || !/^https?:/.test(url)) return [];

        const language = hit.lang === 'Englisch' ? 'Englisch' : 'Deutsch';
        const format = /\.m3u8(\?|$)/i.test(url) ? 'HLS' : /\.mp4(\?|$)/i.test(url) ? 'MP4' : 'auto';
        return [{
            name: 'FilmFrei24',
            title: `${language} · ${format}`,
            url,
            quality: 'auto',
            headers: HEADERS,
        }];
    } catch (e) {
        console.error(`[FilmFrei24] ${e.message}`);
    }
    return [];
}

module.exports = provider(getStreams);
