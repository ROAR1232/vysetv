#!/usr/bin/env node
// Offline self-check of the extractor logic that has no live-network test: node check.js
const assert = require('assert');
const esbuild = require('esbuild');

esbuild.buildSync({ entryPoints: ['shared/extractors/util.js', 'shared/extractors/index.js', 'shared/http.js'], outdir: 'node_modules/.cache/check', bundle: true, format: 'cjs', platform: 'neutral', external: ['cheerio', 'crypto-js'] });
const { unpack, jwplayer } = require('./node_modules/.cache/check/extractors/util.js');

const packed = `<script>eval(function(p,a,c,k,e,d){while(c--)if(k[c])p=p.replace(new RegExp('\\\\b'+c.toString(a)+'\\\\b','g'),k[c]);return p}('0 1=\\'2\\';3.4({5:[{6:"7://8.9/a.b"}]})',12,12,'var|x|h\\u00e9llo|jwplayer|setup|sources|file|https|cdn|example|master|m3u8'.split('|'),0,{}))</script>`;
const code = unpack(packed);
assert.ok(code.startsWith("var x='"), code);
assert.deepStrictEqual(jwplayer(code, 'https://host.tld/e/1'), [{ url: 'https://cdn.example/master.m3u8', quality: 'auto' }]);
assert.deepStrictEqual(jwplayer('sources: [{file:"/v.mp4",label:"720p"}]', 'https://h.tld/x'), [{ url: 'https://h.tld/v.mp4', quality: '720p' }]);


// a provider that fails early while a request is still running must not answer before that request is done
(async () => {
    const { provider, send } = require('./node_modules/.cache/check/http.js');
    let finished = false;
    globalThis.fetch = () => new Promise(resolve => setTimeout(() => { finished = true; resolve({ ok: true }); }, 50));
    console.error = () => {};
    const streams = await provider(async () => { send('https://slow.example'); throw new Error('early'); }).getStreams('1', 'movie');
    assert.deepStrictEqual(streams, []);
    assert.ok(finished, 'getStreams answered while a request was still running');

    // German dub first, then German subtitles, then the rest; huhu.to files "…GerSub…" under plain German
    const { fileNames } = require('./node_modules/.cache/check/http.js');
    fileNames['https://v/2'] = 'KonoSuba E01 GerSub AC3 720p BluRay x264-Fuuko';
    fileNames['https://v/5'] = 'KonoSuba E01 German AC3 720p BluRay x264-Fuuko';
    const named = await provider(async () => [
        { name: 'X', title: 'voe.sx · Ger-Sub', url: 'https://v/1' },
        { name: 'X', title: 'voe.sx · DE', url: 'https://v/2' },
        { name: 'X', title: 'voe.sx · Japanisch, dt. UT', url: 'https://v/3' },
        { name: 'X', title: 'voe.sx · Englisch', url: 'https://v/4' },
        { name: 'X', title: 'voe.sx · Deutsch', url: 'https://v/5' },
    ]).getStreams('1', 'tv', 1, 1);
    assert.deepStrictEqual(named.map(s => s.name), ['X · Deutsch · voe.sx', 'X · Original, dt. UT · voe.sx', 'X · Original, dt. UT · voe.sx',
        'X · Japanisch, dt. UT · voe.sx', 'X · Englisch · voe.sx']);
    assert.deepStrictEqual(named.map(s => s.url.slice(-1)), ['5', '1', '2', '3', '4']);
    assert.strictEqual(named[2].title, 'voe.sx · Original, dt. UT');

    // Dood only ever answers with a Cloudflare challenge, so it must not cost a request
    let asked = 0;
    globalThis.fetch = async () => { asked++; return { ok: false, status: 403 }; };
    const { resolveEmbed } = require('./node_modules/.cache/check/extractors/index.js');
    assert.deepStrictEqual(await resolveEmbed('https://dood.to/e/abc', 'https://x.example/'), []);
    assert.deepStrictEqual(await resolveEmbed('//playmogo.com/e/abc', 'https://x.example/'), []);
    assert.strictEqual(asked, 0);

    // TMDB and the sites cut seasons differently -> resolve by absolute episode position.
    esbuild.buildSync({ entryPoints: ['src/serienstream/common.js'], outfile: 'node_modules/.cache/check/common.js', bundle: true, format: 'cjs', platform: 'neutral' });
    const { resolveEpisodePath } = require('./node_modules/.cache/check/common.js');
    // site "x": Re:ZERO-style, staffeln of 25/25/16/19 (85 total); site "y": Demon Slayer-style 26/18/11/8 (63)
    const siteCounts = { x: [25, 25, 16, 19], y: [26, 18, 11, 8] };
    globalThis.fetch = async url => {
        const m = url.match(/\/anime\/([xy])(?:\/staffel-(\d+))?$/);
        const site = m[1];
        if (!m[2]) return { ok: true, text: async () => siteCounts[site].map((_, i) => `<a href="/anime/${site}/staffel-${i + 1}">S${i + 1}</a>`).join('') };
        const s = Number(m[2]);
        const row = i => `<a href="/anime/${site}/staffel-${s}/episode-${i + 1}">${i + 1}</a>`;
        // every episode is linked twice (number and title column)
        return { ok: true, text: async () => Array.from({ length: siteCounts[site][s - 1] || 0 }, (_, i) => row(i) + row(i)).join('') };
    };
    // Re:ZERO: TMDB one season of 85, the site four seasons
    assert.strictEqual(await resolveEpisodePath('https://a.example', '/anime/x', 1, 78, { 1: 85 }), '/anime/x/staffel-4/episode-12');
    assert.strictEqual(await resolveEpisodePath('https://a.example', '/anime/x', 1, 5, { 1: 85 }), '/anime/x/staffel-1/episode-5');
    assert.strictEqual(await resolveEpisodePath('https://a.example', '/anime/x', 1, 999, { 1: 85 }), null);
    // Demon Slayer: TMDB S3E1 (abs 34) is site staffel-2/episode-8, NOT staffel-3/episode-1 (which is TMDB S4E1)
    assert.strictEqual(await resolveEpisodePath('https://a.example', '/anime/y', 3, 1, { 1: 26, 2: 7, 3: 11, 4: 11, 5: 8 }), '/anime/y/staffel-2/episode-8');
    assert.strictEqual(await resolveEpisodePath('https://a.example', '/anime/y', 4, 1, { 1: 26, 2: 7, 3: 11, 4: 11, 5: 8 }), '/anime/y/staffel-3/episode-1');
    // Serienstream: eigener SHA-256/ALTCHA-Löser muss mit crypto-js übereinstimmen (Salt kürzer und länger als ein Block)
    esbuild.buildSync({ entryPoints: ['src/serienstream/pow.js'], outfile: 'node_modules/.cache/check/pow.js', bundle: true, format: 'cjs', platform: 'neutral' });
    const { sha256Hex, solvePow } = require('./node_modules/.cache/check/pow.js');
    const CryptoJS = require('crypto-js');
    for (const s of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(130)]) assert.strictEqual(sha256Hex(s), CryptoJS.SHA256(s).toString());
    for (const salt of ['83b3f5aa8da5fda344a1', 's'.repeat(70) + '?e=1&']) for (const n of [0, 9, 10, 4321, 100000])
        assert.strictEqual(solvePow(salt, CryptoJS.SHA256(salt + n).toString(), 100000), n);
    assert.strictEqual(solvePow('abc', '00'.repeat(32), 50), null);
    console.log('check ok');
})();
