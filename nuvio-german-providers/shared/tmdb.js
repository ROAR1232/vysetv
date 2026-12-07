import { getJson } from './http.js';

// TMDB API key is hardcoded below (the host app does not inject TMDB_API_KEY).
export async function getMeta(tmdbId, mediaType) {
    const type = mediaType === 'tv' ? 'tv' : 'movie';
    const d = await getJson(`https://api.themoviedb.org/3/${type}/${tmdbId}?api_key=26b34588ce274d969e2aed34eadb8a8b&language=de-DE&append_to_response=external_ids,translations,alternative_titles,seasons`);
    const tr = ((d.translations || {}).translations || []);
    const en = tr.find(t => t.iso_639_1 === 'en' && t.iso_3166_1 === 'US') || tr.find(t => t.iso_639_1 === 'en');
    const alts = ((d.alternative_titles || {}).titles || (d.alternative_titles || {}).results || [])
        .filter(a => a.iso_3166_1 === 'DE' || a.iso_3166_1 === 'AT').map(a => a.title);
    const title = d.title || d.name;
    const originalTitle = d.original_title || d.original_name;
    const englishTitle = en && (en.data.title || en.data.name);
    const date = d.release_date || d.first_air_date || '';
    // episode counts per season -> absolute episode position (season 0 = specials, excluded by callers)
    const seasonCounts = {};
    for (const s of (d.seasons || [])) seasonCounts[s.season_number] = s.episode_count || 0;
    return {
        tmdbId: String(tmdbId),
        type,
        title,
        originalTitle,
        englishTitle,
        year: date ? Number(date.slice(0, 4)) : null,
        imdbId: (d.external_ids || {}).imdb_id || d.imdb_id || null,
        titles: [title, originalTitle, englishTitle].concat(alts).filter((t, i, a) => t && a.indexOf(t) === i),
        seasonCounts,
    };
}
