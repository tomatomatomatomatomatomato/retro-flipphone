import { isFrontSurface, phoneBodyWidth, stickerInset, type Direction, type StickerPlacement } from '../domain/phone'
import { stickerTravelY, frontStickerX } from './phoneStickerGeometry'
import slider from './slider.json'
import antenna from './antenna.json'

const legacy = import.meta.env.DEV && new URLSearchParams(location.search).get('housing') === 'css'

export function renderProjection(id: string, direction: Direction) {
  if ((id !== 'slider' && id !== 'antenna') || legacy) return null
  const data = id === 'slider' ? slider : antenna
  const { yaw, pitch } = data.views[direction]
  const width: number = phoneBodyWidth(id)
  const back = direction === 'back'
  const sign = direction === 'right' ? -1 : 1
  const side = direction === 'left' || direction === 'right'
  const path = `/phones/${id}/${direction}-`
  // Camera-local X and inverted Y in editor units. Z points out of the glass.
  const a = Math.cos(yaw), b = Math.sin(pitch) * Math.sin(yaw)
  const d = Math.cos(pitch), u = -Math.sin(yaw), v = Math.sin(pitch) * a
  function project(x: number, y: number, z: number) {
    return { x: width / 2 + a * x + u * z, y: 230 + b * x + d * (y - 230) + v * z }
  }
  const matrix = (x: number, y: number) => `matrix(${x},${y},0,${d},0,0)`
  const [w,h,cy,z] = data.screen
  const origin = project(-w/2, cy-h/2, z)
  const screen = { left: origin.x, top: origin.y, width: w, height: h, transform: matrix(a,b) }

  function panelAt(y: number) {
    if (back) return y < data.panels[1][0] ? 0 : 1
    return y < data.panels[0][1] ? 0 : 1
  }

  function fragments(sticker: StickerPlacement) {
    const y = stickerInset + sticker.y * stickerTravelY / 100
    const panel = panelAt(y)
    const [, , face, depth] = data.panels[panel]
    const front = isFrontSurface(sticker.surface)
    const center = back || front
      ? stickerInset + (front ? frontStickerX(id, sticker.x) : sticker.x) * (width-32)/100
      : sticker.surface === 'left-side' ? width + depth*sticker.x/100 : -depth*sticker.x/100
    const angle = sticker.rotation * Math.PI / 180
    const radius = 16*(sticker.size ?? 100)/100*(Math.abs(Math.sin(angle))+Math.abs(Math.cos(angle)))
    const strips = [{ name: back ? 'back' : 'front', start: 0, end: width, edge: false }]
    if (side) strips.push(sign > 0
      ? { name: 'left-side', start: width, end: width+depth, edge: true }
      : { name: 'right-side', start: -depth, end: 0, edge: true })
    // The housing bevel is a 5-unit quarter circle in the XZ cross-section.
    // Split it at the seam so the two logical surfaces share the same endpoint.
    const seam = sign > 0 ? width : 0
    const bevel = 5
    function point(t: number) {
      if (back) return { x: t, y }
      const offset = sign*(t-seam)
      if (!side || offset <= -bevel) return project(t-width/2,y,face)
      if (offset >= bevel) return project(sign*width/2,y,face-offset)
      const theta = (offset/bevel+1)*Math.PI/4
      return project(sign*(width/2-bevel+bevel*Math.sin(theta)),y,face-bevel+bevel*Math.cos(theta))
    }
    return strips.filter(s => center+radius>s.start && center-radius<s.end).map(s => {
      const across = back ? 1 : s.edge ? -sign*u : a
      const rise = back ? 0 : s.edge ? -sign*v : b
      const cuts = side ? [-1,-.5,.5,1].map(k => seam+k*bevel).filter(t => t>s.start && t<s.end) : []
      const bounds = [s.start,...cuts,s.end]
      const pieces = bounds.slice(1).flatMap((end,i) => {
        const start = bounds[i]
        if (center+radius<=start || center-radius>=end) return []
        const p = point(start), q = point(end)
        const length = end-start
        return [{ left:p.x, top:p.y, width:length, artworkCenter:center-start,
          across:(q.x-p.x)/length, rise:(q.y-p.y)/length, c:0, d }]
      })
      const hit = point(Math.max(s.start,Math.min(s.end,center)))
      return { name:s.name, pieces, across, rise, hitX:hit.x, hitY:hit.y, mask:path+panel+'.webp' }
    })
  }
  function anchor(sticker: StickerPlacement) {
    const strip = fragments(sticker).find(f => f.name === sticker.surface)
    return strip && { x: strip.hitX, y: strip.hitY, matrix: matrix(strip.across,strip.rise) }
  }
  function move(y: number, dx: number, dy: number, front: boolean) {
    const depth = data.panels[panelAt(stickerInset+y*stickerTravelY/100)][3]
    const across = dx / (front ? a : -sign*u)
    return { x: 100*across/(front ? width-32 : sign*depth),
      y: 100*(dy-across*(front ? b : -sign*v))/d/stickerTravelY }
  }
  function thickness(y: number) {
    return data.panels[panelAt(stickerInset+y*stickerTravelY/100)][3]
  }
  return { path, screen, anchor, fragments, move, thickness }
}

export type Projection = NonNullable<ReturnType<typeof renderProjection>>
