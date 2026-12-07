import { getText, provider } from '../../shared/http.js';
import { getMeta } from '../../shared/tmdb.js';
import { load, all } from '../../shared/dom.js';
import { resolveEmbed } from '../../shared/extractors/index.js';
import { bySlug, pickSeries, resolveEpisodePath } from './common.js';
import { createGate } from './gate.js';

const BASE = 'https://serienstream.to';

async function getStreams(tmdbId, mediaType, season, episode) {
    if (mediaType !== 'tv' || season == null || episode == null) return [];
    try {
        const meta = await getMeta(tmdbId, mediaType);
        let series = null;
        for (const q of meta.titles) {
            const $ = load(await getText(`${BASE}/suche?term=${encodeURIComponent(q)}&tab=shows`, { headers: { Referer: `${BASE}/suche` } }));
            const items = all($, 'a.show-cover').map(a => ({ link: a.attr('href'), title: $('img', a).attr('alt') }));
            if ((series = await pickSeries(items, meta, BASE))) break;
        }
        series = series || await bySlug(BASE, '/serie/', meta);
        if (!series) return [];
        const path = await resolveEpisodePath(BASE, series.link, season, episode, meta.seasonCounts);
        if (!path) return [];
        // the hoster redirect is gated by ALTCHA; one cookie session serves every link on this episode
        const gate = createGate(BASE);
        const epUrl = BASE + path;
        const { html, csrf } = await gate.episode(epUrl);
        const $ = load(html);
        // "Provider" links always answer 410
        const links = all($, '.link-wrapper button').filter(b => b.attr('data-provider-name') !== 'Provider').map(b => ({
            url: b.attr('data-play-url'), lang: b.attr('data-language-label'), langId: b.attr('data-language-id'),
        }));
        // spend the gate solves on German first (1 Deutsch, 3 Ger-Sub, 2 Englisch)
        for (const langId of ['1', '3', '2']) {
            const out = await Promise.all(links.filter(l => l.langId === langId).map(async l => {
                const embed = await gate.pass(l.url, epUrl, csrf).catch(() => null);
                return (await resolveEmbed(embed, epUrl)).map(s => ({
                    name: 'Serienstream', title: `${s.host} · ${l.lang}`, url: s.url, quality: s.quality, headers: s.headers,
                }));
            }));
            const streams = [].concat(...out);
            if (streams.length) return streams;
        }
    } catch (e) {
        console.error(`[Serienstream] ${e.message}`);
    }
    return [];
}

module.exports = provider(getStreams);
