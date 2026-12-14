import type { ReactNode } from 'react'
import type { Direction } from '../domain/phone'
import './MetalPhoneHousing.css'

const legends = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
  ['*', ''], ['0', '+'], ['#', ''],
]

export function MetalPhoneHousing({ direction, clock, screen }: {
  direction: Direction
  clock: string
  screen: ReactNode
}) {
  const back = direction === 'back'
  return (
    <>
      <div className="phone-top metal-lid">
        {back ? (
          <div className="metal-cover-glass">
            <i className="metal-lens" />
            <div className="metal-exterior-lcd"><time>{clock}</time></div>
          </div>
        ) : (
          <div className="metal-display-glass">
            <i className="metal-earpiece" />
            {screen}
          </div>
        )}
        {direction === 'left' && <div className="metal-side-keys"><i /><i /></div>}
        {direction === 'right' && <div className="metal-side-keys"><i /></div>}
      </div>
      <div className="hinge metal-hinge" />
      <div className="phone-bottom metal-base">
        {back ? (
          <>
            <div className="metal-battery-door" />
            <i className="metal-antenna-jack" />
            <i className="metal-rear-speaker" />
          </>
        ) : (
          <>
            <div className="metal-key-sheet" aria-hidden="true">
              <div className="metal-controls">
                <div><span>━</span><span className="metal-call">☎</span></div>
                <div className="metal-nav"><i /><span /></div>
                <div><span>━</span><span className="metal-end">☎</span></div>
              </div>
              <div className="metal-number-keys">
                {legends.map(([key, letters]) => (
                  <div key={key}><b>{key}</b><small>{letters}</small></div>
                ))}
              </div>
            </div>
            <div className="metal-chin"><i /></div>
          </>
        )}
        {direction === 'left' && <i className="metal-usb" />}
      </div>
    </>
  )
}
