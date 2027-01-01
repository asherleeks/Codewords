// What makes a puzzle somebody's favourite, and what that suggests changing.
// Each vote is a choice between the puzzles that person had solved that day, so a busy or quiet week, or a generous
// voter, makes no difference. It only speaks up when a pattern is clear, and it never changes the picks by itself.

import { GROUPS, solve } from './ranker.js';

export const ENOUGH = 20, CLEAR = 2.5;         // votes needed before saying anything, and how many standard errors count as clear

// what might matter: how to measure it, then what to say and suggest if people like more of it, or less
const TRAITS = [
  ['hard', p => +(p.level == 'hard'), 'Hard puzzles are favourites more often than the others', 'a second Hard instead of a Gentle on some days', 'Hard puzzles are favourites less often than the others', 'a second Medium instead of a Hard on some days'],
  ['gentle', p => +(p.level == 'gentle'), 'Gentle puzzles are favourites more often than the others', 'a second Gentle on some days', 'Gentle puzzles are favourites less often than the others', 'making the Gentles more interesting, or dropping them on some days'],
  ['tough', p => p.hard ? p.hard - 3 : 0, 'You prefer puzzles that turn out harder than their level', 'making every level a little harder', 'You prefer puzzles that turn out easier than their level', 'making every level a little easier'],
  ['right', p => +(p.hard == 3), 'You prefer puzzles you rate “about right”', 'keeping each level in a narrower range', 'You prefer puzzles that are a surprise for their level', 'letting each level range more widely'],
  ['green', p => (p.green - 10) / 2, 'You prefer puzzles with more theme words', 'more theme words in each puzzle', 'You prefer puzzles with fewer theme words', 'fewer theme words in each puzzle'],
  ['names', p => +p.names, 'You prefer puzzles with proper names in', 'more themes with names', 'You prefer puzzles without proper names', 'fewer proper names'],
  ['rare', p => (p.facts.rare - .22) / .1, 'You prefer puzzles with more unusual words', 'more unusual words', 'You prefer puzzles with more everyday words', 'more everyday words'],
  ['shape', p => (5 - p.facts.shape) / 2, 'You prefer puzzles with a word that has a telltale pattern', 'a word like that in every puzzle', 'You prefer puzzles without an obvious way in', 'fewer words with telltale patterns'],
  ['long', p => (p.length - 5.8) / .4, 'You prefer puzzles with longer words', 'grids with longer words', 'You prefer puzzles with shorter words', 'grids with shorter words'],
  ['spotted', p => +p.spotted, 'You prefer puzzles where you get the theme first time', 'suspects that are easier to tell apart', 'You prefer puzzles where the theme isn’t obvious', 'suspects that are harder to tell apart'],
  ['slow', p => p.pace, 'You prefer puzzles that take you a while', 'longer solves', 'You prefer puzzles you get through quickly', 'quicker solves'],
];
// what each family of themes is called, and themes the site doesn't have yet that would suit someone who likes it
const KINDS = {
  living: ['living things', ['Insects', 'Dinosaurs', 'Flowers', 'Dogs']], earth: ['the natural world', ['Weather', 'Deserts', 'Islands']],
  ancient: ['the ancient world', ['Vikings', 'The Aztecs and Maya', 'Archaeology']], britain: ['Britain', ['Kings and queens', 'British towns', 'Scotland']],
  places: ['places', ['Capital cities', 'Countries', 'Paris']], leisure: ['food, drink and games', ['Cheese', 'Chess', 'Gardening']],
  darwin: ['Darwin and exploration', ['Fossils', 'The Galápagos', 'Alfred Russel Wallace']], war: ['war and armies', ['Castles', 'The Second World War']],
  festivals: ['festivals', ['Easter', 'Bonfire Night']], religion: ['religion', ['Buddhism', 'Monasteries']], popular: ['popular culture', ['James Bond', 'Doctor Who', 'Football']],
  society: ['politics and society', ['The law', 'Spies', 'Journalism']], ideas: ['ideas', ['Language', 'Anthropology', 'Logic']],
  science: ['science', ['Medicine', 'Computing', 'Space travel']], arts: ['the arts', ['Opera', 'Poetry', 'Film']], people: ['people', ['Poets', 'Inventors', 'Kings and queens']],
};

// choices: [{ options: [{ theme, level, facts, hard, green, names, length, spotted, pace }], pick: which of them }]
export function favourites(choices) {
  const kinds = Object.keys(GROUPS).filter(g => KINDS[g]), n = TRAITS.length + kinds.length, hold = [...TRAITS.map(() => 2), ...kinds.map(() => 2)];
  const X = choices.map(c => c.options.map(p => [...TRAITS.map(t => t[1](p)), ...kinds.map(g => +GROUPS[g].includes(p.theme))]));
  let b = Array(n).fill(0), H;
  for (let round = 0; round < 12; round++) {          // Newton's method, pulled gently towards "makes no difference"
    const g = b.map((v, i) => -hold[i] * v); H = hold.map((v, i) => { const r = Array(n).fill(0); r[i] = v; return r; });
    choices.forEach((c, k) => {
      const e = X[k].map(x => Math.exp(x.reduce((a, v, i) => a + v * b[i], 0))), sum = e.reduce((a, v) => a + v, 0), mid = Array(n).fill(0);
      X[k].forEach((x, j) => x.forEach((v, i) => mid[i] += v * e[j] / sum));
      for (let i = 0; i < n; i++) g[i] += X[k][c.pick][i] - mid[i];
      X[k].forEach((x, j) => { for (let i = 0; i < n; i++) { const d = x[i] - mid[i]; if (d) for (let m = 0; m < n; m++) H[i][m] += e[j] / sum * d * (x[m] - mid[m]); } });
    });
    const step = solve(H, g); b = b.map((v, i) => v + step[i]);
  }
  const sure = b.map((v, i) => { const unit = Array(n).fill(0); unit[i] = 1; return v / Math.sqrt(solve(H, unit)[i]); });
  const all = b.map((v, i) => {
    const up = v > 0; if (i < TRAITS.length) return { name: TRAITS[i][0], by: v, sure: sure[i], says: TRAITS[i][up ? 2 : 4], try: TRAITS[i][up ? 3 : 5] };
    const [what, more] = KINDS[kinds[i - TRAITS.length]];
    return { name: kinds[i - TRAITS.length], by: v, sure: sure[i], says: `Themes about ${what} are favourites ${up ? 'more' : 'less'} often than most`, try: up ? `new themes such as ${more.slice(0, -1).join(', ')} or ${more.at(-1)}` : `fewer themes about ${what}` };
  });
  const hints = choices.length < ENOUGH ? [] : all.filter(h => Math.abs(h.sure) >= CLEAR).sort((a, c) => Math.abs(c.sure) - Math.abs(a.sure)).slice(0, 4);
  return { votes: choices.length, hints: hints.map(h => ({ says: h.says, try: h.try })), all };
}
