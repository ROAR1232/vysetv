#!/usr/bin/env node
// Live regression test for episode mapping (TMDB season/episode -> site staffel/episode): node test-episode.js
// Guards the absolute-position fix: Demon Slayer TMDB S3E1 must land on AniWorld staffel-2/episode-8
// ("Klangsäule Uzui Tengen"), NOT staffel-3/episode-1 ("Jemandes Traum" = TMDB S4E1).
const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');

globalThis.TMDB_API_KEY = process.env.TMDB_API_KEY || fs.readFileSync(path.join(__dirname, '.tmdb_key'), 'utf8').trim();
const out = path.join(__dirname, 'node_modules/.cache/ep');
esbuild.buildSync({ entryPoints: ['src/serienstream/common.js', 'shared/tmdb.js'], outdir: out, bundle: true, format: 'cjs', platform: 'neutral', target: 'es2016', external: ['cheerio', 'crypto-js'] });
const { resolveEpisodePath } = require(path.join(out, 'src/serienstream/common.js'));
const { getMeta } = require(path.join(out, 'shared/tmdb.js'));
const ANI = 'https://aniworld.to';

// [tmdbId, seriesLink, season, episode, expected site path suffix]
const cases = [
    [85937, '/anime/demon-slayer-kimetsu-no-yaiba', 3, 1, 'staffel-2/episode-8'], // the reported bug
    [85937, '/anime/demon-slayer-kimetsu-no-yaiba', 2, 1, 'staffel-2/episode-1'],
    [85937, '/anime/demon-slayer-kimetsu-no-yaiba', 4, 1, 'staffel-3/episode-1'],
    [1429, '/anime/attack-on-titan', 2, 1, 'staffel-2/episode-1'],
    [65930, '/anime/my-hero-academia-anime', 2, 1, 'staffel-2/episode-1'],
];

(async () => {
    let fail = 0;
    for (const [id, link, s, e, exp] of cases) {
        const meta = await getMeta(id, 'tv');
        const got = await resolveEpisodePath(ANI, link, s, e, meta.seasonCounts);
        const want = `${link}/${exp}`;
        const ok = got === want;
        console.log(`${ok ? 'PASS' : 'FAIL'} TMDB ${id} S${s}E${e} -> ${got ? got.split('/stream/')[1] : null} (expect ${exp})`);
        if (!ok) fail++;
    }
    console.log(fail ? `${fail} FAILED` : 'ALL PASS');
    process.exitCode = fail ? 1 : 0;
})();
