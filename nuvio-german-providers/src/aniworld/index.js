import { getText, provider } from '../../shared/http.js';
import { getMeta } from '../../shared/tmdb.js';
import { norm } from '../../shared/match.js';
import { load, all } from '../../shared/dom.js';
import { resolveEmbed } from '../../shared/extractors/index.js';
import { bySlug, pickSeries, resolveEpisodePath } from '../serienstream/common.js';
import { createGate } from '../serienstream/gate.js';

// Since the redesign AniWorld runs the same software as serienstream.to: /suche search page, /anime/<slug> URLs and
// hoster buttons with data-play-url="/r?t=…" behind the same ALTCHA redirect gate. The old /ajax/search is gone (404).
const BASE = 'https://aniworld.to';
// data-language-id: 1 "Deutsch · Synchron", 3 "Deutsch · Untertitel", 2 "Englisch · Untertitel" (audio Japanese)
const LANG = { 1: 'Deutsch', 3: 'Japanisch, dt. UT', 2: 'Japanisch, engl. UT' };

const clean = s => String(s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

async function searchPage(term, type) {
    return load(await getText(`${BASE}/suche?term=${encodeURIComponent(term)}&type=${type}`, { headers: { Referer: `${BASE}/suche` } }));
}

async function searchShows(term) {
    const $ = await searchPage(term, 'shows');
    return all($, 'a.show-cover').map(a => ({ link: a.attr('href'), title: clean($('img', a).attr('alt')) }))
        .filter(i => /^\/anime\/[^/]+$/.test(i.link || ''));
}

async function searchEpisodes(term) {
    const $ = await searchPage(term, 'episodes');
    return all($, 'a.search-row').map(a => ({ link: a.attr('href'), title: clean($('.search-row__title', a).html()) }));
}

// the search wants short queries: 'Frieren: Beyond Journey's End' -> also 'Frieren' (series) / the last part (movies)
const queries = (titles, part) => [].concat(...titles.map(t => [t, part(t.split(/\s[-–:]\s|:\s/))]))
    .filter((x, i, a) => x && x.length > 3 && a.indexOf(x) === i);

async function findSeries(meta, part) {
    for (const term of queries(meta.titles, part)) {
        const series = await pickSeries(await searchShows(term), meta, BASE);
        if (series) return series;
    }
    return bySlug(BASE, '/anime/', meta);
}

// standalone films are their own entry (staffel-1/episode-1); franchise films are staffel-0 episodes
// ("The Last: Naruto the Movie" = Naruto Shippuden S0 E7), found through the episode search
async function findMovie(meta) {
    const last = p => p[p.length - 1];
    const series = await findSeries(meta, last);
    if (series) return series.link + '/staffel-1/episode-1';
    const wanted = meta.titles.map(norm);
    for (const term of queries(meta.titles, last)) {
        const films = (await searchEpisodes(term)).filter(i => /^\/anime\/[^/]+\/staffel-0\/episode-\d+$/.test(i.link || ''));
        const film = films.find(i => wanted.includes(norm(i.title))) || films.find(i => norm(i.title).includes(norm(term)));
        if (film) return film.link;
    }
    return null;
}

async function getStreams(tmdbId, mediaType, season, episode) {
    try {
        const meta = await getMeta(tmdbId, mediaType);
        let path = null;
        if (mediaType === 'movie') path = await findMovie(meta);
        else if (season != null && episode != null) {
            const series = await findSeries(meta, p => p[0]);
            if (series) path = await resolveEpisodePath(BASE, series.link, season, episode, meta.seasonCounts);
        }
        if (!path) return [];
        // one cookie session serves every hoster link of this episode
        const gate = createGate(BASE);
        const epUrl = BASE + path;
        const { html } = await gate.episode(epUrl);
        const $ = load(html);
        // "Anbieter" buttons are placeholders without a hoster behind them
        const links = all($, 'button[data-play-url]').filter(b => b.attr('data-provider-name') !== 'Anbieter').map(b => ({
            url: b.attr('data-play-url'), langId: b.attr('data-language-id'),
        })).filter(l => l.url);
        const resolve = async (l, embed) => (await resolveEmbed(embed, epUrl)).map(s => ({
            name: 'Aniworld', title: `${s.host} · ${LANG[l.langId] || ''}`, url: s.url, quality: s.quality, headers: s.headers,
        }));
        // GET /r?t=… redirects straight to the hoster as long as AniWorld trusts the IP (normal home/mobile lines).
        // Flagged IPs (VPNs, data centres, or ~20 redirects in a short time) get an interactive Turnstile instead,
        // and unlike s.to the ALTCHA alone is rejected there -> no proof-of-work (empty csrf), only the direct hop.
        // Every redirect counts against that budget, so resolve one language at a time: German dub, then German
        // subs, then English subs, and stop at the first that plays.
        for (const langId of ['1', '3', '2']) {
            const group = links.filter(l => l.langId === langId);
            if (!group.length) continue;
            const first = await gate.pass(group[0].url, epUrl, '').catch(() => null);
            if (!first) {
                console.error('[Aniworld] hoster redirect gate closed (IP needs Turnstile)');
                return [];
            }
            const rest = await Promise.all(group.slice(1).map(async l => resolve(l, await gate.pass(l.url, epUrl, '').catch(() => null))));
            const streams = [].concat(await resolve(group[0], first), ...rest);
            if (streams.length) return streams;
        }
    } catch (e) {
        console.error(`[Aniworld] ${e.message}`);
    }
    return [];
}

module.exports = provider(getStreams);
