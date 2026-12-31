export const rates = { UR: 0.02, SSR: 0.08, SR: 0.25, R: 0.65 };
export const levels = Object.keys(rates);

export function fresh() {
  return { counts: {}, likes: [], history: [], total: 0, streak: 0 };
}

// Fixed edition for each title. Local additions follow the same distribution.
export function rankFor(id) {
  let seed = 0;
  for (const c of id) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  const n = seed % 100;
  return n < 5 ? 'UR' : n < 20 ? 'SSR' : n < 50 ? 'SR' : 'R';
}

// A missing tier redistributes its weight, also allowing very small custom pools.
export function draw(pool, previous, quantity, random = Math.random) {
  if (!pool.length || ![1, 10].includes(quantity)) throw new Error('卡池或抽取数量有误');
  const state = { ...previous, counts:{...previous.counts}, history:previous.history.slice() };
  const groups = levels.map(rank => pool.filter(b => b.rank === rank)).filter(g => g.length);
  const batch = [];
  for (let i = 0; i < quantity; i++) {
    const allowed = groups.filter(g => state.streak < 9 || g[0].rank !== 'R');
    const choices = allowed.length ? allowed : groups;
    let roll = random() * choices.reduce((sum, g) => sum + rates[g[0].rank], 0);
    const group = choices.find(g => (roll -= rates[g[0].rank]) < 0) || choices.at(-1);
    const { id, rank } = group[Math.floor(random() * group.length)];
    state.streak = rank === 'R' ? Math.min(9, state.streak + 1) : 0;
    state.counts[id] = (state.counts[id] || 0) + 1;
    state.total++;
    batch.push({ id, first: state.counts[id] === 1 });
  }
  state.history.unshift({ time: Date.now(), batch });
  state.history.length = Math.min(state.history.length, 100);
  return { state, batch };
}

export function shuffled(items) {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
