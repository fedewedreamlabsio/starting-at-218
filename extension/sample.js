// Fictional posts for a self-contained, disposable demo. No Chrome APIs here.
function createSample() {
  const now = Date.now(),
    day = BreakoutsModel.day;
  const data = [
    ['studio_echo', 84300, 'A field guide to the lettering on old train station signs.', 10, 31200],
    [
      'noa_builds',
      46800,
      'I cut the onboarding flow from nine screens to two. Here’s what people actually needed.',
      5,
      3600,
    ],
    ['atlas_notes', 31200, 'Thirty days of sketching the same street corner, one minute at a time.', 8, 3900],
    ['pixel_patio', 16300, 'A tiny tool to test your color palette in every light.', 1, 1200],
    ['everydaytype', 7400, 'Three small typography changes that made our app easier to read.', 12, 3400],
    ['papertrail_co', 5200, 'Every rough draft from our first print run.', 19, 2900],
    ['noa_builds', 2900, 'What I learned from the first ten support emails.', 22, 3600],
    ['desk_notes', 6200, 'Notes from our second design review.', 3, 2100],
    ['pencilmark', 6000, 'A grid for a pocket notebook.', 3, 2000],
    ['field_work', 5800, 'The same route in two different seasons.', 3, 3100],
    ['plainprint', 5400, 'Making a small run of prints.', 3, 1600],
    ['folio_co', 4800, 'The sketches that came before this cover.', 2, 1700],
    ['one_window', 4200, 'Our new window display.', 2, 2200],
  ];
  const feed = {
    type: 'feed',
    seenAt: now - 240000,
    posts: data.map(([handle, views, text, hours], i) => ({
      id: String(i + 1),
      handle,
      views,
      replies: [58, 23, 17, 8, 15, 0, 9, 2, 7, 5, 6, 9, 4][i],
      text,
      createdAt: now - hours * 3600000,
    })),
  };
  const profile = (handle) => {
    const n = data.find((row) => row[0] === handle)?.[4] || 2000;
    return {
      type: 'profile',
      handle,
      seenAt: now,
      posts: [1.1, 0.94, 1.5, 0.7, 1, 0.6, 1.2].map((r, i) => ({
        id: String(100 + i),
        views: Math.round(n * r),
        createdAt: now - (i + 3) * day,
        seenAt: now,
      })),
    };
  };
  let num = 0;
  function add() {
    const moment = Date.now();
    const messages = [
      'I rebuilt the export flow. One little change cut the wait from 40 seconds to 6.',
      'Here’s how we tested the new editor with ten first-time writers.',
      'A week of sketching the same place in different light.',
    ];
    if (!num) feed.posts.find((p) => p.id === '4').views += 1200;
    feed.posts.push({
      id: String(1000 + num),
      handle: 'noa_builds',
      views: 22000 + num * 3200,
      replies: 10 + num,
      text: messages[num++ % messages.length],
      createdAt: moment - 52 * 60000,
    });
    feed.seenAt = moment;
  }
  return { feed, profile, add, history: new Map(data.slice(0, 3).map(([h]) => [h, profile(h).posts])) };
}
