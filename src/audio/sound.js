// The music. The film's clock is the sound card's clock, so picture and score cannot drift apart.
import AUDIO from 'virtual:audio';
export class Sound {
  constructor() { this.on = true; this.ctx = null; this.buf = {}; this.has = (n) => !!AUDIO[n]; }
  // browsers only allow sound after a click, so this is called from one
  async wake() { if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; this.ctx = new C(); this.gain = this.ctx.createGain(); this.gain.connect(this.ctx.destination); } try { await this.ctx.resume(); } catch { /* stays silent */ } }
  async load(n) { if (this.buf[n] || !AUDIO[n] || !this.ctx) return this.buf[n]; try { this.buf[n] = await this.ctx.decodeAudioData(AUDIO[n].slice().buffer); } catch (e) { console.warn('sound', n, e); } return this.buf[n]; }
  async play(n, at = 0, { loop = false, fade = 0.05 } = {}) { this.want = n; const b = await this.load(n); if (this.want !== n) return; this.stop(0.6); if (!b) return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; s.loop = loop; s.connect(g); g.connect(this.gain); const t = this.ctx.currentTime; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + fade); s.start(t, at % b.duration); this.cur = { s, g, n, t0: t - at }; this.want = n; }
  stop(fade = 0.6) { this.want = null; const c = this.cur; if (!c) return; this.cur = null; const t = this.ctx.currentTime; c.g.gain.cancelScheduledValues(t); c.g.gain.setValueAtTime(c.g.gain.value, t); c.g.gain.linearRampToValueAtTime(0.0001, t + fade); c.s.stop(t + fade + 0.05); }
  time(n) { return this.cur && this.cur.n === n && this.ctx.state === 'running' ? this.ctx.currentTime - this.cur.t0 : null; }
  mute(m) { this.on = !m; if (this.gain) this.gain.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.08); }
}
