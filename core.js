/* Race rules. Used by the server, and by the preview page. */
(function (root) {
  const COUNTDOWN = 4, COLORS = 8, HATS = 8;
  // Seconds after the start gun at which each place crosses the line.
  const finish = (rank, n, dur) => dur + (rank < 10 ? rank * 0.28 : 2.8 + (rank - 10) * (6 / Math.max(40, n)));
  const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const int = (v, a, b, d) => { v = Math.floor(Number(v)); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };

  function Game(saved, rnd, now, changed) {
    const S = Object.assign({ ducks: [], phase: 'lobby', race: null, seq: 1, v: 1, set: { winners: 3, dur: 45, sitout: true, open: true, max: 200 }, log: [] }, saved || {});
    const touch = () => { S.v++; changed && changed(S); };
    const secs = () => S.race ? (now() - S.race.at) / 1000 - COUNTDOWN : 0;
    function tick() {
      if (S.phase !== 'race') return;
      const r = S.race, n = r.order.length;
      if (!r.scored && secs() > finish(Math.min(r.winners, n) - 1, n, r.dur)) {
        r.scored = true;
        r.order.slice(0, r.winners).forEach((id, i) => { const d = S.ducks.find(x => x.id === id); if (d) { d.won = r.no; S.log.push({ race: r.no, place: i + 1, ticket: d.ticket, name: d.name, at: now() }); } });
        touch();
      }
      if (secs() > finish(n - 1, n, r.dur) + 2) { S.phase = 'result'; touch(); }
    }
    const racers = () => S.ducks.filter(d => !(S.set.sitout && d.won));
    const pub = d => ({ id: d.id, name: d.name, ticket: d.ticket, color: d.color, hat: d.hat, won: d.won || 0 });
    return {
      state: S,
      join(b) {
        tick();
        const t = clean(b.t, 64); if (t.length < 16) return { error: 'Please reload the page and try again.' };
        const mine = S.ducks.find(d => d.t === t);
        const ticket = Math.floor(Number(b.ticket)), name = clean(b.name, 18);
        if (!mine && !S.set.open) return { error: 'Joining is closed for now.' };
        if (mine && S.phase === 'race' && S.race.order.includes(mine.id)) return { error: 'Your duck is racing. You can change it after this race.' };
        if (!(ticket >= 1 && ticket <= S.set.max)) return { error: `Enter your ticket number, from 1 to ${S.set.max}.` };
        if (!name) return { error: 'Enter a name for the big screen.' };
        if (S.ducks.some(d => d.ticket === ticket && d !== mine)) return { error: `Ticket ${ticket} already has a duck. Check your number, or ask the crew.` };
        const f = { ticket, name, color: int(b.color, 0, COLORS - 1, 0), hat: int(b.hat, 0, HATS - 1, 0) };
        if (mine) { if (mine.won) f.ticket = mine.ticket; Object.assign(mine, f); } else S.ducks.push(Object.assign({ id: S.seq++, t, won: 0 }, f));
        touch(); return this.me(t);
      },
      me(t) {
        tick();
        const d = S.ducks.find(x => x.t === t), r = S.race, o = { phase: S.phase, count: S.ducks.length, open: S.set.open, max: S.set.max };
        if (!d) return o;
        o.duck = pub(d);
        if (r && S.phase !== 'lobby') {
          const k = r.order.indexOf(d.id); o.racing = k >= 0;
          if (k >= 0 && secs() > finish(k, r.order.length, r.dur)) { o.place = k + 1; o.of = r.order.length; o.winner = k < r.winners; }
        }
        return o;
      },
      all(v) {
        tick();
        if (v === S.v) return { v: S.v, same: true };
        return { v: S.v, phase: S.phase, set: S.set, ducks: S.ducks.map(pub), log: S.log, race: S.race && { no: S.race.no, order: S.race.order, dur: S.race.dur, winners: S.race.winners }, t: secs(), left: racers().length };
      },
      act(b) {
        tick();
        const c = b.do;
        if (c === 'start') {
          if (S.phase === 'race') return { error: 'A race is already running.' };
          const o = racers().map(d => d.id);
          if (o.length < 2) return { error: 'You need at least two ducks to race.' };
          for (let i = o.length - 1; i > 0; i--) { const j = rnd(i + 1); [o[i], o[j]] = [o[j], o[i]]; }
          S.race = { no: (S.race ? S.race.no : 0) + 1, order: o, dur: S.set.dur, winners: Math.min(S.set.winners, o.length), at: now(), scored: false };
          S.phase = 'race';
        } else if (S.phase === 'race' && c !== 'set') return { error: 'Wait for the race to finish.' };
        else if (c === 'lobby') S.phase = 'lobby';
        else if (c === 'set') {
          const s = b.set || {};
          if ('winners' in s) S.set.winners = int(s.winners, 1, 10, 3);
          if ('dur' in s) S.set.dur = int(s.dur, 15, 120, 45);
          if ('max' in s) S.set.max = int(s.max, 2, 2000, 200);
          if ('sitout' in s) S.set.sitout = !!s.sitout;
          if ('open' in s) S.set.open = !!s.open;
          if ('link' in s) { const l = clean(s.link, 200); if (l && !/^https?:\/\/[^\s]+$/.test(l)) return { error: 'The guest link must start with http:// or https://.' }; S.set.link = l; }
        } else if (c === 'remove') { S.ducks = S.ducks.filter(d => d.id !== b.id); S.phase = 'lobby'; }
        else if (c === 'clear') { S.ducks = []; S.log = []; S.race = null; S.phase = 'lobby'; }
        else return { error: 'Unknown command.' };
        touch(); return this.all();
      }
    };
  }
  const api = { Game, finish, COUNTDOWN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Race = api;
})(this);
