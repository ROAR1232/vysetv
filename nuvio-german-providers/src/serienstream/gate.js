import { send, UA, absolute } from '../../shared/http.js';
import { solvePow } from './pow.js';

// s.to gates the episode->hoster redirect behind ALTCHA proof-of-work. The "turnstile" tier is only the UI:
// GET /api/inline/verify-init always returns an ALTCHA challenge and POST /r accepts the `altcha` field without
// any cf-turnstile-response. Solve SHA256(salt + n) == challenge (n <= maxnumber; ~100k crypto-js hashes < 0.4 s).
// The DDoS-Guard + Laravel session cookies must persist across episode GET -> verify-init -> POST /r, and Nuvio's
// fetch has no cookie jar, so carry them by hand and follow redirects manually to keep every hop's Set-Cookie.
export function createGate(base) {
    const jar = {};
    const cookieStr = () => Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
    const harvest = res => {
        const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie()
            : (res.headers.get('set-cookie') || '').split(/,(?=\s*[\w-]+=)/).filter(Boolean);
        for (const c of list) { const kv = c.split(';')[0]; const i = kv.indexOf('='); if (i > 0) jar[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); }
    };
    async function walk(url, extra, method, body) {
        let res;
        for (let hop = 0; hop < 6; hop++) {
            const headers = Object.assign({ 'User-Agent': UA, 'Accept-Language': 'de-DE,de;q=0.9', Cookie: cookieStr() }, extra);
            res = await send(url, { method, body, redirect: 'manual', headers });
            harvest(res);
            const loc = res.headers.get('location');
            if (method === 'GET' && loc && [301, 302, 303, 307, 308].includes(res.status)) { url = absolute(loc, url); continue; }
            return res;
        }
        return res;
    }
    return {
        // GET the episode page keeping its cookies; return the html and the CSRF token for POST /r
        async episode(epUrl) {
            const res = await walk(epUrl, {}, 'GET');
            const html = res.ok ? await res.text() : '';
            return { html, csrf: (html.match(/name="_token" value="([^"]+)"/) || [])[1] || '' };
        },
        // solve the gate for one hoster link (data-play-url = /r?t=TOKEN) -> the final hoster URL, or null
        async pass(playUrl, epUrl, csrf) {
            // Erst ohne Gate versuchen: Solange s.to die IP nicht drosselt, leitet GET /r?t=… direkt zum Hoster
            // weiter. Das spart den Proof-of-Work, der in Nuvios QuickJS auf TV-Hardware viele Sekunden kostet.
            const direct = await send(absolute(playUrl.replace(/&amp;/g, '&'), base), {
                redirect: 'manual', headers: { 'User-Agent': UA, 'Accept-Language': 'de-DE,de;q=0.9', Cookie: cookieStr(), Referer: epUrl },
            }).catch(() => null);
            if (direct) {
                harvest(direct);
                const to = direct.headers.get('location');
                if (to && [301, 302, 303, 307, 308].includes(direct.status)) {
                    const target = absolute(to, base);
                    if (!target.startsWith(base)) return target;
                }
            }
            const t = decodeURIComponent((playUrl.match(/[?&]t=([^&]+)/) || [])[1] || '');
            if (!t || !csrf) return null;
            const init = await walk(base + '/api/inline/verify-init', { Referer: epUrl }, 'GET');
            if (!init.ok) return null;
            const ch = await init.json();
            if (!ch || ch.algorithm !== 'SHA-256') return null;
            const number = solvePow(ch.salt, ch.challenge, ch.maxnumber);
            if (number == null) return null;
            const altcha = btoa(JSON.stringify({ algorithm: ch.algorithm, challenge: ch.challenge, number, salt: ch.salt, signature: ch.signature }));
            const res = await walk(base + '/r', { Referer: epUrl, Origin: base, 'Content-Type': 'application/x-www-form-urlencoded' }, 'POST',
                `_token=${encodeURIComponent(csrf)}&t=${encodeURIComponent(t)}&altcha=${encodeURIComponent(altcha)}`);
            const loc = res.headers.get('location');
            return loc && [301, 302, 303, 307, 308].includes(res.status) ? absolute(loc, base) : null;
        },
    };
}
