export const field = 120
export const birdX = 29
export const gateWidth = 14
export const stepSeconds = 1 / 120

interface Gate {
  x: number
  center: number
  halfGap: number
  passed: boolean
}

export function newFlight() {
  return {
    y: 60, velocity: -38, score: 0, time: 0, over: false,
    gates: [{ x: 112, center: 60, halfGap: 31, passed: false }] as Gate[],
  }
}

export type Flight = ReturnType<typeof newFlight>

export function flap(flight: Flight) {
  if (!flight.over) flight.velocity = -58
}

// Fixed time steps keep collision and scoring independent of the display's refresh rate.
export function advance(f: Flight, random = Math.random) {
  if (f.over) return
  f.time += stepSeconds
  f.velocity += 176 * stepSeconds
  f.y += f.velocity * stepSeconds
  const difficulty = Math.min(f.score / 20, 1)
  const speed = 35 + 20 * difficulty
  const top = f.y - 5, bottom = f.y + 5
  if (top <= 0 || bottom >= field) {
    f.over = true
    return
  }
  for (const gate of f.gates) {
    gate.x -= speed * stepSeconds
    if (gate.x + gateWidth < birdX - 6) {
      if (!gate.passed) {
        gate.passed = true
        f.score++
      }
    } else if (gate.x <= birdX + 6 &&
      (top <= gate.center - gate.halfGap || bottom >= gate.center + gate.halfGap)) {
      f.over = true
      return
    }
  }
  const last = f.gates[f.gates.length - 1]
  if (last.x <= field - 80) {
    const offset = (random() - .5) * (34 + difficulty * 18)
    f.gates.push({ x: last.x + 80, center: Math.max(37, Math.min(83, last.center + offset)),
      halfGap: 30 - difficulty * 10, passed: false })
  }
  if (f.gates[0].x < -gateWidth) f.gates.shift()
}
