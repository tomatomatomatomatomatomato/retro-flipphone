import { birdX, field, gateWidth, type Flight } from '../domain/eggBird'

const ink = '#293f66'
const palette: Record<string,string> = {
  k: ink, w: '#fffdf0', y: '#ffdb78', o: '#ec853c', p: '#f68a8e',
  g: '#53c6a6', b: '#5c95d0', s: '#f4b353',
}

// A tiny sprout, a cracked eggshell and a mail satchel.
const bird = [
  '.....kk..kk.....',
  '.....kgkkgk.....',
  '......kggk......',
  '.....kkkkkk.....',
  '....kyyyyyyk....',
  '...kyyyyyyyyk...',
  '..kyyyyyyykwk...',
  '..kyyyyyyykkkko.',
  '.kyyyyyyppyykooo',
  '.kyyyyyyyyyyk...',
  '..kwywwywwywk...',
  '..kwwwwwwwwk....',
  '...kkbbbbkk.....',
  '....okkkko......',
]
const digits = [
  '75557','26227','71747','71717','55711','74717','74757','71111','75757','75717',
]

export function paintFlight(ctx: CanvasRenderingContext2D, f: Flight, phase: 'ready'|'playing'|'over') {
  function rect(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(x), Math.round(y), w, h)
  }
  function sprite(rows: string[], x: number, y: number, scale = 1) {
    rows.forEach((line, j) => [...line].forEach((pixel, i) => {
      if (pixel !== '.') rect(x+i*scale, y+j*scale, scale, scale, palette[pixel])
    }))
  }
  function number(n: number, x: number, y: number) {
    const chars = String(n).padStart(2,'0')
    for (const [i, digit] of [...chars].entries()) {
      for (const [row, bits] of [...digits[Number(digit)]].entries()) {
        for (let col = 0; col < 3; col++)
          if (Number(bits) & (4 >> col)) rect(x+i*8+col*2, y+row*2, 2, 2, ink)
      }
    }
  }
  rect(0,0,field,field,'#91d4f4')
  for (let i=0;i<6;i++) rect(0,36+i*14,field,14,['#a1dcf8','#afe4fa','#c0ecfb','#c9f2fa','#d9f7fa','#e2fbfa'][i])
  for (const [start,y] of [[18,27],[97,16],[64,68],[124,86],[4,91]]) {
    const x = (start + 180 - (f.time*6)%180)%180 - 26
    rect(x,y,30,5,'#d8effc')
    rect(x+2,y-3,26,6,'white')
    rect(x+7,y-7,14,6,'white')
    rect(x+11,y-9,7,3,'white')
  }
  // Distant tiled rooftops scroll more slowly than the gates.
  for (let i=0;i<12;i++) {
    const x = i*12 - (f.time*11)%12
    const y = 108 + ((i+Math.floor(f.time*11/12))*7%9)
    rect(x,y,11,14,'#88bdce')
    rect(x+2,y-2,7,2,'#88bdce')
    rect(x+2,y+2,2,2,'#fff7b9')
    rect(x+6,y+2,2,2,'#ddf9fe')
  }
  if (phase !== 'ready') {
    for (const gate of f.gates) {
      const x = Math.round(gate.x)
      for (const sign of [-1,1]) {
        const edge = Math.round(gate.center + sign*gate.halfGap)
        const y = sign < 0 ? 0 : edge
        const height = sign < 0 ? edge : field-edge
        rect(x+2,y,gateWidth-4,height,ink)
        rect(x+3,y,8,height,'#5885b5')
        rect(x+4,y,4,height,'#b8f2ef')
        for (let j=12;j<height;j+=9) rect(x+3,edge+sign*j,8,2,'#39688d')
        const cap = sign < 0 ? edge-10 : edge
        rect(x,cap,gateWidth,10,ink)
        rect(x+1,cap+1,12,8,'#ff9785')
        rect(x+2,cap+2,10,5,'#fff7db')
        for (let i=0;i<4;i++) {
          rect(x+3+i,cap+2+i,2,1,'#df6374')
          rect(x+9-i,cap+2+i,2,1,'#df6374')
        }
      }
    }
    const width = Math.max(2,String(f.score).length)*8+6
    rect(4,4,width,16,ink)
    rect(5,5,width-2,14,'#fffde4')
    number(f.score,8,7)
  }
  const scale = phase === 'ready' ? 2 : 1
  const x = phase === 'ready' ? 44 : birdX-8
  const y = phase === 'ready' ? 34 : Math.round(f.y)-8
  sprite(bird,x,y,scale)
  const up = phase !== 'playing' || Math.floor(f.time*7)%2 === 0
  sprite(up ? ['kkkk..','kwwwkk','.kwwwk','..kkk.'] : ['..kkk.','.kwwwk','kwwwkk','kkkk..'],x,y+(up ? 6 : 9)*scale,scale)
  if (phase !== 'playing') {
    const over = phase === 'over'
    rect(21,72,78,18,ink)
    rect(22,73,76,15,over ? '#ffd4c5' : '#fff5c4')
    ctx.fillStyle = ink
    ctx.textAlign = 'center'
    ctx.font = 'bold 11px monospace'
    ctx.fillText(over ? 'GAME OVER' : '▶ START',60,84)
    if (over) number(f.score,61-Math.max(2,String(f.score).length)*4,93)
  }
}
