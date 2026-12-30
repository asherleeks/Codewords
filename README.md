# Codewords

Ten codeword puzzles (cipher crosswords) to play in the browser: one plain, three themed and six with a hidden theme to guess. It's a plain static site with no build step, no libraries and no tracking. Progress is saved in the player's own browser.

## Files

- `index.html`: the page, with the list of puzzles and the playing screen
- `style.css`: how it looks, including the print layout
- `app.js`: how it plays
- `puzzles.js`: the puzzles themselves
- `fonts/`: Libre Franklin and Patrick Hand, both under the SIL Open Font Licence

## Running it

Open `index.html` in a browser. To put it online with GitHub Pages, go to Settings, then Pages, and deploy from the `main` branch, folder `/ (root)`.

## Changing anything

When you change `style.css`, `puzzles.js` or `app.js`, raise the `?v=` number after all three in `index.html`. Otherwise people who have visited before can get the new page with their saved copy of the old files, and it breaks.

## Adding a puzzle

Each entry in `PUZZLES` in `puzzles.js` has:

- `id`: used in the link, so `mystery-3` opens at `#mystery-3`
- `name`, `level`, `about`: the text shown
- `given`: the starter letters, by number
- `key`: the 26 answer letters in reverse number order, in base64
- `grid`: 13 rows of 13 numbers, with 0 for a black square
- `secret` (mystery puzzles only): base64 of `[theme, squares]`, where `theme` is a position in `THEMES` and `squares` lists the cells of the theme words as `row * 13 + column`

The base64 is only there so that nobody reads an answer by accident. It isn't secure, and doesn't need to be.

The front page has a switch to hide the starters. Every puzzle has only one solution even without them.

Colours follow the order of the list, in the `data-p` rules at the top of `style.css`.

Every puzzle here was checked by computer to have exactly one solution against a list of about 277,000 words.
