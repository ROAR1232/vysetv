// Schneller ALTCHA-Löser: findet n mit SHA256(salt + n) == challenge.
// crypto-js legt pro Hash mehrere Objekte an und baut Hex-Strings; in Nuvios QuickJS kostet das
// ~50 µs pro Hash (100k ≈ 5 s auf einem M1, auf TV-Hardware ein Vielfaches). Hier läuft eine
// allokationsfreie SHA-256-Kompression direkt auf Int32-Wörtern und vergleicht Wörter statt Hex.
const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
].map(x => x | 0);
const H0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19].map(x => x | 0);

function utf8(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
        let c = str.charCodeAt(i);
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
}

// Kompressionsfunktion über `blocks` (Int32-Wörter, Vielfaches von 16) ab Zustand `h` (wird überschrieben)
function compress(h, words, nWords, w) {
    for (let off = 0; off < nWords; off += 16) {
        for (let i = 0; i < 16; i++) w[i] = words[off + i];
        for (let i = 16; i < 64; i++) {
            const a = w[i - 15], b = w[i - 2];
            const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
            const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        let A = h[0], B = h[1], C = h[2], D = h[3], E = h[4], F = h[5], G = h[6], H = h[7];
        for (let i = 0; i < 64; i++) {
            const S1 = ((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7));
            const t1 = (H + S1 + ((E & F) ^ (~E & G)) + K[i] + w[i]) | 0;
            const S0 = ((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10));
            const t2 = (S0 + ((A & B) ^ (A & C) ^ (B & C))) | 0;
            H = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
        }
        h[0] = (h[0] + A) | 0; h[1] = (h[1] + B) | 0; h[2] = (h[2] + C) | 0; h[3] = (h[3] + D) | 0;
        h[4] = (h[4] + E) | 0; h[5] = (h[5] + F) | 0; h[6] = (h[6] + G) | 0; h[7] = (h[7] + H) | 0;
    }
}

// Liefert die Hex-SHA-256 eines Strings (für Tests gegen crypto-js)
export function sha256Hex(str) {
    const bytes = utf8(str);
    const h = H0.slice(), w = new Array(64);
    const words = pad(bytes);
    compress(h, words, words.length, w);
    return h.map(x => ('00000000' + (x >>> 0).toString(16)).slice(-8)).join('');
}

function pad(bytes) {
    const len = bytes.length, total = ((len + 9 + 63) >> 6) << 4;
    const words = new Array(total).fill(0);
    for (let i = 0; i < len; i++) words[i >> 2] |= bytes[i] << (24 - (i & 3) * 8);
    words[len >> 2] |= 0x80 << (24 - (len & 3) * 8);
    words[total - 1] = len * 8;
    return words;
}

// n in [0, max] mit SHA256(salt + n) == challenge (hex), sonst null
export function solvePow(salt, challenge, max) {
    const target = [];
    for (let i = 0; i < 8; i++) target.push(parseInt(challenge.slice(i * 8, i * 8 + 8), 16) | 0);
    const prefix = utf8(salt), h = new Int32Array(8), w = new Int32Array(64);
    // Ganze 64-Byte-Blöcke des Salts einmal vorab komprimieren (Midstate), nur der Rest variiert.
    const full = prefix.length >> 6 << 6, mid = H0.slice();
    if (full) { const pre = new Int32Array(full >> 2); for (let i = 0; i < full; i++) pre[i >> 2] |= prefix[i] << (24 - (i & 3) * 8); compress(mid, pre, pre.length, w); }
    const rest = prefix.slice(full);
    let digits = 0, words = null, nWords = 0;
    for (let n = 0, next = 1; n <= max; n++) {
        if (n === 0 || n === next) {
            // neue Stellenzahl: Puffer mit Salt-Rest, Padding und Länge einmal neu aufbauen
            if (n) { digits++; next *= 10; } else { digits = 1; next = 10; }
            const len = rest.length + digits, total = ((len + 9 + 63) >> 6) << 4;
            words = new Int32Array(total); nWords = total;
            for (let i = 0; i < rest.length; i++) words[i >> 2] |= rest[i] << (24 - (i & 3) * 8);
            words[len >> 2] |= 0x80 << (24 - (len & 3) * 8);
            words[total - 1] = (full + len) * 8;
        }
        // Ziffern von n direkt in die Wörter schreiben (vorher löschen)
        let m = n;
        for (let d = digits - 1; d >= 0; d--) {
            const i = rest.length + d, sh = 24 - (i & 3) * 8;
            words[i >> 2] = (words[i >> 2] & ~(0xff << sh)) | ((48 + m % 10) << sh);
            m = (m / 10) | 0;
        }
        for (let i = 0; i < 8; i++) h[i] = mid[i];
        compress(h, words, nWords, w);
        if (h[0] === target[0] && h[1] === target[1] && h[2] === target[2] && h[3] === target[3]
            && h[4] === target[4] && h[5] === target[5] && h[6] === target[6] && h[7] === target[7]) return n;
    }
    return null;
}
