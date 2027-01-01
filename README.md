# Codewords

A family codeword site: three new puzzles a day, each with a hidden theme, and a shared scoreboard.

It runs on Cloudflare Workers. `public/` is the site, `src/worker.js` hands out the puzzles and keeps the scores, and `wrangler.jsonc` tells Cloudflare how to put the two together. Every push to `main` updates the live site.

## Putting it online

1. In the Cloudflare dashboard, create a Worker by importing this repository. Leave the build command empty and the deploy command as `npx wrangler deploy`.
2. Open the address it gives you **straight away**. The first person to visit chooses the family password.

## What it stores

First names, solving times, letters checked, wrong letters, letters revealed, theme guesses and when they were made, ratings, favourites, and the order each person filled in the letters. That's kept in one small database in the Cloudflare account, and only someone with the family password can read it. Half-finished puzzles stay in the player's own browser.

The family table counts puzzles from 1 January 2027 on (`START` in `app.js`). Solves from before that are kept, and the weekly pick still learns from them.

People pick their own name from a list, so it relies on nobody pretending to be somebody else.

## The puzzles

`src/bank.json` holds them all. `daily` is the first day, `extras` is the ten from before the site was a family one, and `pool` is what every later day is picked from. A puzzle in the pool has:

- `n`, `theme`, `about`, `words`: its number, theme, one-line introduction and answers
- `starts`: a version with 3, 2 and 1 starters, each with the starters (`given`) and what the ranker needs to know (`facts`)
- `key`: the 26 answers in reverse number order, in base64
- `spots`: base64 of the squares that belong to theme words, as `row * 13 + column`
- `grid`: 13 rows of 13 numbers, with 0 for a black square

The base64 only stops anyone reading an answer by accident. A day's puzzles aren't sent out until that day has begun somewhere in the world, and the theme is left out of what's sent.

`src/notes.json` has a short note on how each theme word fits its theme. They're sent with each puzzle, and shown by the button that appears once it's solved and the theme has been named.

## Picking each week's puzzles

`src/ranker.js` does this, the first time anyone opens the site each week (weeks start on Monday).

1. `learn` compares everybody's ratings and times with what it expected. Ratings are read against the level, so "easy" for a Hard means about Medium. It allows for some people being quicker, or harsher, than others, and for themes that turn out harder or easier than they look.
2. `plan` picks 21 puzzles. No word comes up twice in a day. No two themes in a day are related, such as authors and literature, and the closest pairs aren't on neighbouring days either. A theme rests for at least five days. The six suspects come from six different categories, and none can be ruled out because it came up recently. After that, it aims for steady difficulty, few repeated words over any seven days, and an even spread of themes. Christmas only comes up from December to Twelfth Night, and Halloween only in October.

At the same time, `src/likes.js` looks at the votes for favourite. Each vote is treated as a choice between the puzzles that person solved that day, and it checks whether level, difficulty, theme, number of theme words, names, word length and so on make a puzzle more likely to win. It needs 20 votes, and only speaks up when a pattern is clear (in tests on made-up families with no preferences, it raised a false alarm less than one week in ten). The family page shows what it found and what might be worth trying. It doesn't change the picks.

Once a week has been picked it doesn't change. When the pool runs low the site stops adding days, and the family page says when that will be.

## The check

`check/check.mjs` runs before every update. It makes sure each puzzle has exactly one answer, with and without its starters, against about 233,000 words of four to nine letters, along with a few simpler checks. It then rehearses every week to come and checks the rules above. If anything fails, the update stops and the live site stays as it was. Run it yourself with `node check/check.mjs`.

## Changing anything

- When you change `style.css` or `app.js`, raise the `?v=` number after both in `public/index.html`. Otherwise people can get a new page with their saved copy of the old files.
- To try it on your own computer, run `npm install` and then `npm run dev`.
- To start the scores again or change the password, delete the Worker in Cloudflare and import it again. That erases every score.

The `index.html` outside `public/` is all that’s left of the old GitHub Pages site. It forwards people to the new address, and takes their saved puzzles with them the first time.
