// Shared by ios-audit.spec.mjs and ios-look.spec.mjs: the Apple build,
// signed in, a 30-record crate, Apple's API mocked.
import { fileURLToPath } from 'node:url';
const ME = '00000000-0000-4000-8000-000000000001';
const ART = 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/x.jpg/100x100bb.jpg';
const ARTISTS = ['Frank Ocean', 'Kendrick Lamar', 'SZA', 'Radiohead', 'Tyler, the Creator', 'Little Simz', 'Charli XCX', 'Drake', 'Björk', 'Stormzy'];
const song = (n, coll, name) => ({
  wrapperType: 'track', kind: 'song', artistId: 7, artistName: 'Frank Ocean', collectionId: coll, collectionName: name,
  trackId: 9000 + n, trackName: 'Track ' + n, trackNumber: n, discNumber: 1, trackCount: 12, trackTimeMillis: 200000,
  previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/p' + n + '.m4a', artworkUrl100: ART,
  trackViewUrl: 'https://music.apple.com/gb/album/x/' + coll + '?i=' + (9000 + n), collectionViewUrl: 'https://music.apple.com/gb/album/x/' + coll,
  releaseDate: '2016-08-20T07:00:00Z', primaryGenreName: 'Pop'
});

export async function setup(page) {
  await page.route('https://is1-ssl.mzstatic.com/**', r => r.fulfill({ path: fileURLToPath(new URL('../../assets/icons/icon-512.png', import.meta.url)) }));
  await page.route('https://itunes.apple.com/**', r => {
    const u = new URL(r.request().url());
    if (u.pathname === '/lookup') return r.fulfill({ json: { resultCount: 13, results: [
      { wrapperType: 'collection', collectionType: 'Album', collectionId: 111, collectionName: 'Blonde', artistId: 7, artistName: 'Frank Ocean',
        artworkUrl100: ART, trackCount: 12, releaseDate: '2016-08-20T07:00:00Z', collectionViewUrl: 'https://music.apple.com/gb/album/blonde/111' },
      ...Array.from({ length: 12 }, (_, i) => song(i + 1, 111, 'Blonde'))] } });
    return r.fulfill({ json: { resultCount: 12, results: Array.from({ length: 12 }, (_, i) => song(i + 1, 111, 'Blonde')) } });
  });
  const user = { id: ME, email: 'tester@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { age_band: 'adult' } };
  const profile = { id: ME, username: 'tester', bio: '', avatar_url: '', top3: [], discs: 26432, lifetime_xp: 40000, ratings_visibility: 'public', login_streak: 3 };
  await page.route(/supabase\.co\/auth\/v1\/user/, r => r.fulfill({ json: user }));
  await page.route(/supabase\.co\/rest\/v1\/profiles/, r => r.fulfill({ json: r.request().headers().accept?.includes('object+json') ? profile : [profile] }));
  const albums = {}, now = Date.now();
  for (let i = 0; i < 30; i++) {
    const a = ARTISTS[i % ARTISTS.length];
    albums['am' + (1000 + i)] = { id: 'am' + (1000 + i), name: 'Record ' + (i + 1) + ' with a properly long title', artist: a, art: ART, score: 50 + (i * 7) % 50,
      savedAt: now - i * 86400000 * 9, ratedAt: now - i * 86400000 * 9, history: [{ s: 60, t: now - 300 * 86400000 }, { s: 50 + (i * 7) % 50, t: now - i * 86400000 }] };
  }
  await page.addInitScript(([u, albums]) => {
    const t = Math.floor(Date.now() / 1000);
    localStorage.setItem('vinall_rights', 'apple');
    localStorage.setItem('sb-obqwjntjlyuawmybkddm-auth-token', JSON.stringify({ access_token: 'test.' + btoa(JSON.stringify({ sub: u.id, exp: t + 3600 })) + '.x', token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, refresh_token: 'test', user: u }));
    localStorage.setItem('vinall_local_owner', u.id);
    localStorage.setItem('crate_onboard_v1', JSON.stringify({ done: true, at: Date.now(), step: 99 }));
    localStorage.setItem('crate_albums_v1', JSON.stringify(albums));
  }, [user, albums]);
}

