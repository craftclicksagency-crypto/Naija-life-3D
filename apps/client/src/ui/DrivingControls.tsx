import React, { useEffect, useRef, useState } from 'react';
import { cameraMode, useCameraMode } from '../engine/camera/cameraMode';
import { inputManager } from '../engine/input/InputManager';
import { SteeringWheel, WHEEL_LOCK } from '../engine/input/steeringWheel';
import { carMotion, carSpecOf, drivingState } from '../gameplay/vehicleDriving';
import { playerHorn } from '../gameplay/playerHorn';
import { tapProps } from './touchTap';
import { toggleSteeringMode, useSteeringMode } from './steeringMode';
import { useBodyClass } from './useBodyClass';
import './drivingControls.css';

const SWEEP = 120; // degrees the needle turns each side of the top
const polar = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; };
const arc = (from: number, to: number, r: number) => { const [x0, y0] = polar(from, r), [x1, y1] = polar(to, r); return `M${x0} ${y0}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1} ${y1}`; };

/** Press and hold with any finger or the mouse. Losing the pointer in any way (lifted, cancelled) lets go. */
function holdProps(press: () => void, release: () => void): React.HTMLAttributes<HTMLElement> {
  return {
    onPointerDown: (e) => {
      if (e.button > 0) return;
      e.preventDefault();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
      press();
    },
    onPointerUp: release, onPointerCancel: release, onLostPointerCapture: release,
    onContextMenu: (e) => e.preventDefault(),
  };
}

/**
 * On-screen controls while you drive: steering wheel (or arrows), brake and gas pedals, speedometer, horn, camera.
 * Touch and mouse; the keyboard works as well, and the wheel and the dial always show what the car is doing (also
 * under auto drive). They are moved directly every frame, without React renders.
 */
export const DrivingControls = React.memo(function DrivingControls({ carKey, type }: { carKey: string; type: string }) {
  const steering = useSteeringMode();
  const camMode = useCameraMode();
  const [wheel] = useState(() => new SteeringWheel(inputManager));
  const wheelRef = useRef<HTMLDivElement>(null);
  const rimRef = useRef<SVGSVGElement>(null);
  const needleRef = useRef<SVGGElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const gearRef = useRef<HTMLSpanElement>(null);
  const gasRef = useRef<HTMLButtonElement>(null);
  const brakeRef = useRef<HTMLButtonElement>(null);
  useBodyClass('has-driving-controls', true);

  const top = carSpecOf(type).maxSpeed * 3.6;
  const step = top > 120 ? 40 : top > 60 ? 20 : 10;
  const dialMax = Math.ceil(top / step) * step;
  const marks = Array.from({ length: dialMax / step + 1 }, (_, i) => i * step);

  // let go of everything when the controls go away (getting out) or the steering control is swapped
  useEffect(() => () => { wheel.release(); inputManager.wheel.steer = 0; }, [steering, wheel]);
  useEffect(() => () => { inputManager.wheel.gas = false; inputManager.wheel.brake = false; playerHorn.release(); }, []);

  useEffect(() => {
    let raf = 0, kmh = -1, gear = '', rim = NaN, needle = NaN;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const m = carMotion(carKey), v = drivingState.key === carKey ? drivingState.speed : 0;
      const turn = wheel.held ? inputManager.wheel.steer : m ? m.steer / m.maxSteer : 0;
      const r = Math.round(((turn * WHEEL_LOCK * 180) / Math.PI) * 2) / 2;
      if (rimRef.current) { if (r !== rim) rimRef.current.style.transform = `rotate(${(rim = r)}deg)`; } else rim = NaN;
      const exact = Math.abs(v) * 3.6, n = Math.round((Math.min(1, exact / dialMax) * 2 - 1) * SWEEP * 2) / 2;
      if (n !== needle) needleRef.current?.setAttribute('transform', `rotate(${(needle = n)} 50 50)`);
      if (Math.round(exact) !== kmh && speedRef.current) speedRef.current.textContent = String((kmh = Math.round(exact)));
      const g = v > 0.3 ? 'D' : v < -0.3 ? 'R' : 'N';
      if (g !== gear && gearRef.current) gearRef.current.textContent = gear = g;
      const throttle = inputManager.pedals();
      gasRef.current?.classList.toggle('down', throttle > 0);
      brakeRef.current?.classList.toggle('down', throttle < 0);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [carKey, dialMax, wheel]);

  const fromCentre = (e: React.PointerEvent): [number, number] => {
    const b = wheelRef.current!.getBoundingClientRect();
    return [e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2];
  };
  const letGo = (e: React.PointerEvent) => wheel.end(e.pointerId);
  const arrow = (steer: -1 | 1) => holdProps(() => { inputManager.wheel.steer = steer; }, () => { if (inputManager.wheel.steer === steer) inputManager.wheel.steer = 0; });

  return (
    <div className="mobile-controls-overlay drive-controls" data-testid="driving-controls">
      {steering === 'wheel' ? (
        <div ref={wheelRef} className="drive-wheel" data-testid="steering-wheel" role="img" aria-label="Steering wheel: drag round to steer (keyboard: A and D)"
          onPointerDown={(e) => {
            if (e.button > 0 || !wheel.start(e.pointerId, ...fromCentre(e))) return;
            e.preventDefault();
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
          }}
          onPointerMove={(e) => wheel.move(e.pointerId, ...fromCentre(e))}
          onPointerUp={letGo} onPointerCancel={letGo} onLostPointerCapture={letGo}>
          <svg ref={rimRef} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="42" fill="none" stroke="#0b1119" strokeWidth="13" />
            <circle cx="50" cy="50" r="42" fill="none" stroke="#263445" strokeWidth="9" />
            <path d={arc(-62, -28, 42)} className="drive-wheel-grip" /><path d={arc(28, 62, 42)} className="drive-wheel-grip" />
            <path d={arc(-5, 5, 42)} stroke="#fff" strokeWidth="9" fill="none" />
            <path d="M10 46 Q30 40 50 40 Q70 40 90 46 L88 56 Q70 56 62 64 L57 90 H43 L38 64 Q30 56 12 56Z" fill="#182331" stroke="#34465a" strokeWidth="1.5" />
            <circle cx="50" cy="53" r="12" fill="#0d141d" stroke="#00d67d" strokeWidth="1.5" />
            <text x="50" y="57" textAnchor="middle" fontSize="11" fontWeight="800" fill="#fff">NL</text>
          </svg>
        </div>
      ) : (
        <div className="drive-arrows">
          <button type="button" className="drive-arrow" data-testid="steer-left" aria-label="Steer left (hold)" {...arrow(-1)}>{'\u25C0\uFE0E'}</button>
          <button type="button" className="drive-arrow" data-testid="steer-right" aria-label="Steer right (hold)" {...arrow(1)}>{'\u25B6\uFE0E'}</button>
        </div>
      )}

      <div className="drive-dial" data-testid="driving-hud">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="48" fill="rgba(9, 13, 18, 0.86)" stroke="rgba(255,255,255,0.22)" strokeWidth="2" />
          <path d={arc(-SWEEP, 40, 42)} fill="none" stroke="#00d67d" strokeWidth="3.5" />
          <path d={arc(40, 84, 42)} fill="none" stroke="#f5a623" strokeWidth="3.5" />
          <path d={arc(84, SWEEP, 42)} fill="none" stroke="#ef4444" strokeWidth="3.5" />
          {marks.map((k) => { const [x, y] = polar((k / dialMax) * 2 * SWEEP - SWEEP, 32); return <text key={k} x={x} y={y + 3} textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#e2e8f0">{k}</text>; })}
          <g ref={needleRef}><path d="M48 52 L50 16 L52 52Z" fill="#ff4d4d" /></g>
          <circle cx="50" cy="50" r="4.5" fill="#e2e8f0" />
        </svg>
        <div className="drive-dial-read"><span ref={speedRef} data-testid="driving-speed" /><small>KM/H · <span ref={gearRef} data-testid="driving-gear" /></small></div>
      </div>

      <div className="drive-buttons">
        <button type="button" className="action-circle-btn" data-testid="steering-mode" {...tapProps(toggleSteeringMode)}
          aria-label={steering === 'wheel' ? 'Steer with arrow buttons' : 'Steer with the wheel'}>
          <span className="drive-icon">{steering === 'wheel' ? '\u25C0\uFE0E\u25B6\uFE0E' : '\u25CE'}</span><span className="drive-label">{steering === 'wheel' ? 'ARROWS' : 'WHEEL'}</span>
        </button>
        <button type="button" className="action-circle-btn" data-testid="camera-toggle" {...tapProps(() => cameraMode.toggle())}
          aria-label={camMode === 'first' ? 'Switch to third-person view' : 'Switch to first-person view'} aria-pressed={camMode === 'first'} title="Camera view (C)">
          <span className="drive-icon">{camMode === 'first' ? '👁' : '🎥'}</span><span className="drive-label">{camMode === 'first' ? '1ST' : '3RD'}</span>
        </button>
        <button type="button" className="action-circle-btn" data-testid="horn-button" aria-label="Horn (hold)" title="Horn (hold H)" {...holdProps(() => playerHorn.press(), () => playerHorn.release())}>
          <span className="drive-icon">📯</span><span className="drive-label">HORN</span>
        </button>
      </div>

      <div className="drive-pedals">
        <button ref={brakeRef} type="button" className="drive-pedal brake" data-testid="brake-pedal" aria-label="Brake, hold to reverse" title="Brake / reverse (S)"
          {...holdProps(() => { inputManager.wheel.brake = true; }, () => { inputManager.wheel.brake = false; })}><i /><span>BRAKE</span></button>
        <button ref={gasRef} type="button" className="drive-pedal gas" data-testid="gas-pedal" aria-label="Accelerate" title="Accelerate (W)"
          {...holdProps(() => { inputManager.wheel.gas = true; }, () => { inputManager.wheel.gas = false; })}><i /><span>GAS</span></button>
      </div>
    </div>
  );
});
