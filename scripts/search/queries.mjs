// Representative searches for the ranking fixtures and their expectations.
// `top` is a title/artist that must lead the first `within` results; checked on the
// providers that actually return it (Apple's word search cannot complete a partial word).
export const QUERIES = [
  // mainstream, typed partially or by title alone
  { q: 'sick', kind: 'song', top: { t: /^sicko mode/i, a: /travis scott/i }, within: 1, providers: ['deezer'] },
  { q: 'blinding lights', kind: 'song', top: { t: /^blinding lights$/i, a: /weeknd/i }, within: 1 },
  { q: 'bohemian', kind: 'song', top: { t: /^bohemian rhapsody/i, a: /queen/i }, within: 1 },
  { q: 'hello', kind: 'song', top: { t: /^hello$/i, a: /adele/i }, within: 2 },
  { q: 'drake', kind: 'song', top: { a: /^drake$/i }, within: 1 },
  // ambiguous: one title, many artists
  { q: 'fancy', kind: 'song', top: { t: /^fancy/i }, within: 1 },
  { q: 'stay', kind: 'song', top: { t: /^stay/i }, within: 1 },
  // combined artist + title, both orders; niche records must be reachable this way
  { q: 'frank ocean nikes', kind: 'song', top: { t: /^nikes/i, a: /frank ocean/i }, within: 1 },
  { q: 'pink white frank ocean', kind: 'song', top: { t: /^pink \+ white/i, a: /frank ocean/i }, within: 1 },
  { q: 'twilight sad sick', kind: 'song', top: { t: /^sick$/i, a: /twilight sad/i }, within: 1 },
  { q: 'sick sea girls', kind: 'song', top: { t: /^sick$/i, a: /sea girls/i }, within: 1 },
  { q: 'adelitas way sick', kind: 'song', top: { t: /^sick$/i, a: /adelitas way/i }, within: 1 },
  // albums
  { q: 'blonde', kind: 'album', top: { t: /^blonde$/i, a: /frank ocean/i }, within: 2 },
  { q: 'frank ocean blonde', kind: 'album', top: { t: /^blonde$/i, a: /frank ocean/i }, within: 1 },
  { q: 'in rainbows', kind: 'album', top: { t: /^in rainbows$/i, a: /radiohead/i }, within: 1 },
  { q: 'astroworld', kind: 'album', top: { t: /^astroworld$/i, a: /travis scott/i }, within: 1 },
  { q: 'demos before prom', kind: 'album', top: { t: /^demos before prom/i, a: /malcolm todd/i }, within: 1 },
  { q: 'twilight sad no one can ever know', kind: 'album', top: { t: /^no one can ever know/i, a: /twilight sad/i }, within: 1 },
  { q: 'radiohead', kind: 'album', top: { a: /^radiohead$/i }, within: 3 },
  // partial artist names and titles still being typed (Apple: artist completion, apple.js expansion)
  { q: 'radioh', kind: 'song', top: { a: /^radiohead$/i }, within: 1 },
  { q: 'radioh', kind: 'album', top: { a: /^radiohead$/i }, within: 1 },
  { q: 'kendr', kind: 'song', top: { a: /^kendrick lamar$/i }, within: 1 },
  { q: 'frank oc', kind: 'song', top: { a: /^frank ocean$/i }, within: 1 },
  { q: 'taylor sw', kind: 'song', top: { a: /^taylor swift$/i }, within: 1 },
  { q: 'weekn', kind: 'song', top: { a: /^the weeknd$/i }, within: 1 },
  { q: 'billie eil', kind: 'album', top: { a: /^billie eilish$/i }, within: 1 },
  { q: 'frank ocean nik', kind: 'song', top: { t: /^nikes/i, a: /frank ocean/i }, within: 1 },
  { q: 'weekn', kind: 'album', top: { a: /^the weeknd$/i }, within: 1 },
  { q: 'frank oc', kind: 'album', top: { a: /^frank ocean$/i }, within: 1 },
  { q: 'kendr', kind: 'album', top: { a: /^kendrick lamar$/i }, within: 1 },
  { q: 'arctic monk', kind: 'album', top: { a: /^arctic monkeys$/i }, within: 1 },
  // artists
  { q: 'drake', kind: 'artist', top: { a: /^drake$/i }, within: 1 },
  { q: 'steve lacy', kind: 'artist', top: { a: /^steve lacy$/i }, within: 1 },
  { q: 'the weeknd', kind: 'artist', top: { a: /^the weeknd$/i }, within: 1 },
];
