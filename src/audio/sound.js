// The music. The film's clock is the sound card's clock, so picture and score cannot drift apart.
import AUDIO from 'virtual:audio';
import { loops as LOOPS } from '../score/cues.json';
export class Sound {
  constructor() { this.on = true; this.ctx = null; this.buf = {}; this.beds = {}; this.has = (n) => !!AUDIO[n]; }
  // browsers only allow sound after a click, so this is called from one
  async wake() { if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; this.ctx = new C(); this.gain = this.ctx.createGain(); this.gain.connect(this.ctx.destination); } try { await this.ctx.resume(); } catch { /* stays silent */ } }
  async load(n) { if (this.buf[n] || !AUDIO[n] || !this.ctx) return this.buf[n]; try { this.buf[n] = await this.ctx.decodeAudioData(AUDIO[n].slice().buffer); } catch (e) { console.warn('sound', n, e); } return this.buf[n]; }
  async play(n, at = 0, { loop = false, fade = 0.05 } = {}) { this.want = n; const b = await this.load(n); if (this.want !== n) return; this.stop(0.6); if (!b) return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; s.loop = loop; if (loop && LOOPS[n]) { s.loopStart = LOOPS[n].loopStart; s.loopEnd = LOOPS[n].loopEnd; } s.connect(g); g.connect(this.gain); const t = this.ctx.currentTime; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + fade); s.start(t, at % b.duration); this.cur = { s, g, n, t0: t - at }; this.want = n; }
  stop(fade = 0.6) { this.want = null; const c = this.cur; if (!c) return; this.cur = null; const t = this.ctx.currentTime; c.g.gain.cancelScheduledValues(t); c.g.gain.setValueAtTime(c.g.gain.value, t); c.g.gain.linearRampToValueAtTime(0.0001, t + fade); c.s.stop(t + fade + 0.05); }
  // The sound of wherever you are, under the music. mix = { river: 0.3, birds: 0.1, ... }; anything not named fades out.
  ambience(mix) { if (!this.ctx) return; for (const n in LOOPS.ambience) { const want = mix[n] || 0, b = this.beds[n]; if (want > 0.004 && !b) { this.beds[n] = { to: 0 }; this.load(`amb-${n}`).then((buf) => { if (!buf) return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), L = LOOPS.ambience[n]; s.buffer = buf; s.loop = true; s.loopStart = L.loopStart; s.loopEnd = L.loopEnd; g.gain.value = 0; s.connect(g); g.connect(this.gain); s.start(0, L.loopStart); this.beds[n] = { g, to: 0 }; }); } else if (b?.g && Math.abs(b.to - want) > 0.004) { b.to = want; b.g.gain.setTargetAtTime(want, this.ctx.currentTime, 0.9); } } }
  time(n) { return this.cur && this.cur.n === n && this.ctx.state === 'running' ? this.ctx.currentTime - this.cur.t0 : null; }
  mute(m) { this.on = !m; if (this.gain) this.gain.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.08); }
}
