# Codewords

A family codeword site: three new puzzles a day, each with a hidden theme, and a shared scoreboard.

It runs on Cloudflare Workers. `public/` is the site, `src/worker.js` hands out the puzzles and keeps the scores, and `wrangler.jsonc` tells Cloudflare how to put the two together. Every push to `main` updates the live site.

## Putting it online

1. In the Cloudflare dashboard, create a Worker by importing this repository. Leave the build command empty and the deploy command as `npx wrangler deploy`.
2. Open the address it gives you **straight away**. The first person to visit chooses the family password.

## What it stores

First names, solving times, mistakes, letters revealed, theme guesses and when they were made, ratings, favourites, and the order each person filled in the letters. That's kept in one small database in the Cloudflare account, and only someone with the family password can read it. Half-finished puzzles stay in the player's own browser.

People pick their own name from a list, so it relies on nobody pretending to be somebody else.

## The puzzles

`src/bank.json` holds them all. `daily` has three for each day, and `extras` is the first ten.

- `id`: the date and a letter, such as `2027-01-04-b`
- `level`: `gentle` (three starters), `medium` (two) or `hard` (one)
- `options`: the six themes to choose from
- `given`: the starter letters, by number
- `key`: the 26 answers in reverse number order, in base64
- `secret`: base64 of `[answer, squares]`, where `answer` is a position in `options` and `squares` lists the cells of the theme words as `row * 13 + column`
- `grid`: 13 rows of 13 numbers, with 0 for a black square

The base64 only stops anyone reading an answer by accident. A day's puzzles aren't sent out until that day has begun somewhere in the world.

## The check

`check/check.mjs` runs before every update. It makes sure each puzzle has exactly one answer, with and without its starters, against about 233,000 words of four to nine letters, along with a few simpler checks. If any puzzle fails, the update stops and the live site stays as it was. Run it yourself with `node check/check.mjs`.

## Changing anything

- When you change `style.css` or `app.js`, raise the `?v=` number after both in `public/index.html`. Otherwise people can get a new page with their saved copy of the old files.
- To try it on your own computer, run `npm install` and then `npm run dev`.
- To start the scores again or change the password, delete the Worker in Cloudflare and import it again. That erases every score.

The `index.html` outside `public/` is all that’s left of the old GitHub Pages site. It forwards people to the new address, and takes their saved puzzles with them the first time.
