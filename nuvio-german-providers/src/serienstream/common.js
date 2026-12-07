import { getText, UA, send } from '../../shared/http.js';
import { score } from '../../shared/match.js';

// Aniworld and Serienstream hide hosters behind a 30x redirect. Let the client follow it and take the final URL:
// aniworld sends that 301 with "content-encoding: gzip" and an empty body, which OkHttp (Nuvio desktop/Android)
// can only survive by not reading it, and Nuvio strips any Accept-Encoding a plugin sets (iOS ignores manual redirects anyway).
export async function followRedirect(url, referer) {
    const res = await send(url, { headers: { 'User-Agent': UA, Referer: referer } });
    return res.url && res.url !== url ? res.url : null;
}

// exact title matches only; several (remakes, same-name shows) -> the one whose page links the TMDB IMDb id
export async function pickSeries(items, meta, base) {
    const hits = items.filter(i => score(i.title, null, meta) >= 3);
    if (hits.length > 1 && meta.imdbId) {
        for (const h of hits) if ((await getText(base + h.link)).includes(meta.imdbId)) return h;
    }
    return hits[0] || null;
}

// TMDB and these sites split the same show into seasons differently (Demon Slayer: TMDB S2=7/S3=11 vs
// AniWorld staffel-2=18/staffel-3=11, both 63 total). Mapping staffel-${season}/episode-${episode} directly then
// plays a real but WRONG episode. Resolve by absolute episode position instead: sum TMDB's episode_count for the
// seasons before the requested one (specials season 0 excluded), then walk the site's staffeln from staffel-1
// accumulating their episode counts until that position is reached. Invariant to how either side cuts seasons.
export async function resolveEpisodePath(base, link, season, episode, seasonCounts) {
    const counts = seasonCounts || {};
    const haveCounts = Object.keys(counts).some(k => +k >= 1 && counts[k] > 0);
    // without TMDB season data an absolute position is unsafe for multi-season requests -> keep direct coordinates
    if (!haveCounts && season > 1) return `${link}/staffel-${season}/episode-${episode}`;
    let abs = episode;
    for (let n = 1; n < season; n++) abs += counts[n] || 0;
    const seriesHtml = await getText(base + link).catch(() => '');
    const staffeln = [...new Set((seriesHtml.match(new RegExp(`${link}/staffel-(\\d+)`, 'g')) || [])
        .map(m => Number(m.match(/staffel-(\d+)$/)[1])))].filter(s => s >= 1).sort((a, b) => a - b);
    if (!staffeln.length) return `${link}/staffel-${season}/episode-${episode}`;
    for (const s of staffeln) {
        const html = await getText(`${base}${link}/staffel-${s}`).catch(() => '');
        const count = new Set(html.match(new RegExp(`${link}/staffel-${s}/episode-\\d+`, 'g'))).size;
        if (!count) continue;
        if (abs <= count) return `${link}/staffel-${s}/episode-${abs}`;
        abs -= count;
    }
    return null;
}

// both sites' search misses many exact titles (s.to has "Dark" only on result page 3), so guess the slug and verify via IMDb id
export async function bySlug(base, prefix, meta) {
    if (!meta.imdbId) return null;
    for (const t of meta.titles) {
        const link = prefix + t.toLowerCase().replace(/['’]/g, '').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
            .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const html = await getText(base + link).catch(() => '');
        if (html.includes(meta.imdbId)) return { link, title: t };
    }
    return null;
}
