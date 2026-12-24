// The basket physics: pictures fly in, land with a squash and confetti, and tumble out again.
import { iconColors, iconUrl } from '../lib/icons'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
export const SPRING = 'linear(0, .009, .035 2.1%, .141, .281 6.7%, .723 12.9%, .938 16.7%, 1.017, 1.077, 1.121, 1.149 24.3%, 1.159, 1.163, 1.161, 1.154 29.9%, 1.129 32.8%, 1.051 39.6%, 1.017 43.1%, .991, .977 51%, .974 53.8%, .975 57.1%, .997 69.8%, 1.003 76.9%, 1.004 83.8%, 1)'

const basket = () => [...document.querySelectorAll<HTMLElement>('[data-basket]')].find(e => e.offsetParent !== null || e.getClientRects().length > 0)
const middle = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

function sprite(icon: string, size: number) {
  const el = document.createElement('img')
  el.src = iconUrl(icon); el.alt = ''; el.className = 'sprite'
  el.style.width = el.style.height = `${size}px`
  document.body.append(el)
  return el
}
/** play(el, ms, p => {x,y,rotate,scale}) samples a path into keyframes, so it runs off the main thread */
function play(el: HTMLElement, ms: number, at: (p: number) => { x: number; y: number; r: number; s: number; o?: number }) {
  const half = el.offsetWidth / 2, tall = el.offsetHeight / 2, n = Math.max(12, Math.round(ms / 22))
  const frames = Array.from({ length: n + 1 }, (_, i) => {
    const f = at(i / n)
    return { transform: `translate3d(${f.x - half}px, ${f.y - tall}px, 0) rotate(${f.r}deg) scale(${f.s})`, opacity: f.o ?? 1 }
  })
  const a = el.animate(frames, { duration: ms, easing: 'linear', fill: 'both' })
  a.onfinish = a.oncancel = () => el.remove()
  return a.finished.catch(() => {})
}

export function burst(x: number, y: number, colors: string[], count = 16) {
  if (calm()) return
  for (let i = 0; i < count; i++) {
    const el = document.createElement('i'); el.className = 'confetti'
    el.style.background = colors[i % colors.length]
    el.style.width = `${rnd(7, 12)}px`; el.style.height = `${rnd(3, 5)}px`
    document.body.append(el)
    const a = rnd(-Math.PI, 0), v = rnd(60, 190), spin = rnd(-700, 700), ms = rnd(550, 950), turn = rnd(0, 360)
    play(el, ms, p => { const t = p * ms / 1000; return { x: x + Math.cos(a) * v * t, y: y + Math.sin(a) * v * t + 330 * t * t, r: turn + spin * t, s: 1 - p * .5, o: p > .7 ? (1 - p) / .3 : 1 } })
  }
}
export function squash(el?: Element | null) {
  if (!el || calm()) return
  el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22,.76) translateY(5px)', offset: .16 }, { transform: 'scale(.86,1.16) translateY(-4px)', offset: .38 },
    { transform: 'scale(1.07,.95)', offset: .6 }, { transform: 'scale(.98,1.02)', offset: .8 }, { transform: 'scale(1)' }], { duration: 560, easing: 'ease-out' })
}
/** The picture on the card recoils when a copy leaves it. */
export function recoil(el?: Element | null) {
  if (!el || calm()) return
  el.animate([{ transform: 'none' }, { transform: 'translateY(9px) scale(1.07,.86) rotate(5deg)', offset: .18 }, { transform: 'translateY(-7px) scale(.95,1.08) rotate(-6deg)', offset: .42 },
    { transform: 'translateY(2px) scale(1.02,.98) rotate(2deg)', offset: .68 }, { transform: 'none' }], { duration: 620, easing: 'ease-out' })
}

/** From the card, spinning in an arc above the basket, then down into it. */
export function flyToBasket(from: Element | null | undefined, icon: string) {
  const goal = basket()
  if (!from || !goal || calm()) { squash(goal); return }
  recoil(from)
  const r = from.getBoundingClientRect(), a = middle(r), b = middle(goal.getBoundingClientRect())
  const down = b.y > a.y, top = { x: b.x - (down ? 0 : 6), y: down ? Math.min(a.y - 40, b.y - 150) : Math.max(b.y - 62, 6) }
  const bend = { x: a.x + (top.x - a.x) * .22, y: top.y - 14 }
  const spin = (b.x >= a.x ? 1 : -1) * rnd(190, 260), end = Math.min(.42, 34 / r.width)
  const rise = .6
  const el = sprite(icon, r.width)
  play(el, 780, p => {
    if (p < rise) { // slows down towards the top
      const q = p / rise, t = 1 - (1 - q) ** 1.65, u = 1 - t
      return { x: u * u * a.x + 2 * u * t * bend.x + t * t * top.x, y: u * u * a.y + 2 * u * t * bend.y + t * t * top.y, r: spin * p, s: q < .2 ? 1 + q * .5 : 1.1 - (1.1 - .62) * ((q - .2) / .8) }
    }
    const q = (p - rise) / (1 - rise) // and drops
    return { x: top.x + (b.x - top.x) * q, y: top.y + (b.y - top.y) * q * q, r: spin * p, s: .62 + (end - .62) * q }
  }).then(() => { squash(goal); burst(b.x, b.y - 6, iconColors(icon)) })
}

/** Jumps out of the basket and falls off the screen. */
export function dropFromBasket(icon: string, towards?: Element | null) {
  const goal = basket()
  if (!goal || calm()) return
  const b = middle(goal.getBoundingClientRect()), x1 = towards ? middle(towards.getBoundingClientRect()).x + 20 : b.x - 120
  squash(goal); burst(b.x, b.y - 4, iconColors(icon), 9)
  const ms = 1050, vx = (x1 - b.x) / .8, spin = Math.sign(vx || 1) * rnd(260, 420), up = -330, g = (2 * (innerHeight + 90 - b.y - up * ms / 1000)) / (ms / 1000) ** 2
  play(sprite(icon, 58), ms, p => { const t = p * ms / 1000; return { x: b.x + vx * t, y: b.y + up * t + g * t * t / 2, r: spin * t, s: Math.min(1, .45 + p * 3) } })
}
