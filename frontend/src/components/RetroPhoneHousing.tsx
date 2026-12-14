import type { ReactNode } from 'react'
import type { Direction } from '../domain/phone'
import './RetroPhoneHousing.css'

function NumberKeys() {
  const letters = ['', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ', '', '+', '']
  return <div className="retro-number-keys" aria-hidden="true">
    {Array.from('123456789*0#', (digit, index) => <div key={digit}><b>{digit}</b><small>{letters[index]}</small></div>)}
  </div>
}

export function RetroPhoneHousing({ direction, screen }: { direction: Direction; screen: ReactNode }) {
  const back = direction === 'back'
  const side = direction === 'left' || direction === 'right'
  return (
    <div className="retro-housing">
      <div className="slider-chassis">
        <div className="slider-rails" />
        {side && <div className="slider-side-track" aria-hidden="true" />}
        {back ? <><div className="retro-battery-door" /><i className="slider-back-grille retro-grille" /></> : <NumberKeys />}
      </div>
      <div className="slider-panel">
        {back ? <><i className="retro-camera" /><div className="slider-rear-seam" /></> : <>
          <i className="retro-grille" />
          {screen}
          <div className="slider-controls" aria-hidden="true"><span>━<br />☎</span><i /><span>━<br />☎</span></div>
          <i className="slider-grip" />
        </>}
      </div>
    </div>
  )

}
