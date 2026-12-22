import { cameraMode, useCameraMode } from '../engine/camera/cameraMode';
import React, { useRef, useState, useEffect } from 'react';
import { tapProps } from './touchTap';
import { inputManager } from '../engine/input/InputManager';
import { TouchStick } from '../engine/input/touchStick';
import type { SupportedActions } from '../character/config/characterAssets';

interface MobileControlsProps {
  /** Actions the active character has animations for; unsupported ones are not offered. */
  supportedActions?: SupportedActions;
  /** False while seated in a vehicle: joystick and walking buttons are hidden (camera drag stays). */
  walkingEnabled?: boolean;
}

export const MobileControls: React.FC<MobileControlsProps> = ({ supportedActions = { wave: false, sit: false }, walkingEnabled = true }) => {
  const camMode = useCameraMode();
  const hasGestures = supportedActions.wave || supportedActions.sit;
  const joystickBaseRef = useRef<HTMLDivElement>(null);
  const joystickKnobRef = useRef<HTMLDivElement>(null);

  const [isJoystickActive, setIsJoystickActive] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isActionActive, setIsActionActive] = useState(false);

  const [stick] = useState(() => new TouchStick(inputManager));

  // Camera touch tracking
  const cameraTouchIdRef = useRef<number | null>(null);
  const cameraLastPosRef = useRef<{ x: number; y: number } | null>(null);

  // The knob is moved directly: a React render for every finger movement competed with the game for the main thread.
  const setKnobOffset = ({ x, y }: { x: number; y: number }) => {
    const knob = joystickKnobRef.current;
    if (knob) knob.style.transform = `translate(${x}px, ${y}px)`;
  };

  // 1. Virtual Joystick Touch Handlers
  // Walking controls hidden (e.g. seated in a car): drop any joystick touch in progress.
  useEffect(() => {
    if (walkingEnabled) return;
    stick.release();
    setIsJoystickActive(false);
    setKnobOffset({ x: 0, y: 0 });
  }, [walkingEnabled, stick]);

  // No preventDefault in these handlers: React's touch listeners are passive (the call would only log an
  // error); page scrolling and zooming are already stopped by touch-action: none on these zones.
  const handleJoystickTouchStart = (e: React.TouchEvent) => {
    const touch = e.changedTouches[0], rect = joystickBaseRef.current?.getBoundingClientRect();
    if (!rect) return;
    const centre = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const offset = stick.start(touch.identifier, touch.clientX, touch.clientY, centre, Array.from(e.touches, (t) => t.identifier));
    if (!offset) return;
    setIsJoystickActive(true);
    setKnobOffset(offset);
  };

  const handleJoystickTouchMove = (e: React.TouchEvent) => {
    for (const touch of Array.from(e.changedTouches)) {
      const offset = stick.move(touch.identifier, touch.clientX, touch.clientY);
      if (offset) setKnobOffset(offset);
    }
  };

  const handleJoystickTouchEnd = (e: React.TouchEvent) => {
    for (const touch of Array.from(e.changedTouches)) {
      if (!stick.end(touch.identifier)) continue;
      setIsJoystickActive(false);
      setKnobOffset({ x: 0, y: 0 });
    }
  };

  // 2. Camera Touch Drag Handlers
  const handleCameraTouchStart = (e: React.TouchEvent) => {
    // a finger that vanished without a touch end must not block the camera
    if (cameraTouchIdRef.current !== null && Array.from(e.touches).some((t) => t.identifier === cameraTouchIdRef.current)) return;

    const touch = e.changedTouches[0];
    cameraTouchIdRef.current = touch.identifier;
    cameraLastPosRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleCameraTouchMove = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === cameraTouchIdRef.current && cameraLastPosRef.current) {
        const deltaX = touch.clientX - cameraLastPosRef.current.x;
        const deltaY = touch.clientY - cameraLastPosRef.current.y;

        inputManager.cameraTouchDelta.x += deltaX;
        inputManager.cameraTouchDelta.y += deltaY;

        cameraLastPosRef.current = { x: touch.clientX, y: touch.clientY };
        break;
      }
    }
  };

  const handleCameraTouchEnd = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === cameraTouchIdRef.current) {
        cameraTouchIdRef.current = null;
        cameraLastPosRef.current = null;
        break;
      }
    }
  };

  // 3. Sprint Toggle
  const toggleRun = () => {
    const next = !isRunning;
    setIsRunning(next);
    inputManager.isRunToggled = next;
  };

  // 4. Action Button
  const handleActionStart = () => {
    setIsActionActive(true);
    inputManager.isActionPressed = true;
  };

  const handleActionEnd = () => {
    setIsActionActive(false);
    inputManager.isActionPressed = false;
  };

  // Clear on window blur / unmount
  useEffect(() => {
    return () => {
      stick.release();
      cameraTouchIdRef.current = null;
    };
  }, [stick]);

  const [isGesturesOpen, setIsGesturesOpen] = useState(false);

  // Trigger quick gesture
  const triggerGesture = (action: 'wave' | 'thumbs_up' | 'point' | 'sit' | 'stand') => {
    inputManager.triggerAction(action);
    setIsGesturesOpen(false);
  };

  return (
    <div className="mobile-controls-overlay">
      {/* A. Right side camera touch zone */}
      <div
        className="mobile-camera-zone"
        data-testid="camera-zone"
        onTouchStart={handleCameraTouchStart}
        onTouchMove={handleCameraTouchMove}
        onTouchEnd={handleCameraTouchEnd}
        onTouchCancel={handleCameraTouchEnd}
      />

      {/* B. Left side movement thumbstick */}
      {walkingEnabled && (
      <div
        ref={joystickBaseRef}
        className="mobile-joystick-zone"
        data-testid="joystick"
        onTouchStart={handleJoystickTouchStart}
        onTouchMove={handleJoystickTouchMove}
        onTouchEnd={handleJoystickTouchEnd}
        onTouchCancel={handleJoystickTouchEnd}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Joystick outer base ring */}
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: '50%',
            background: 'rgba(14, 21, 30, 0.65)',
            border: isJoystickActive ? '2px solid #00d67d' : '2px solid rgba(255, 255, 255, 0.18)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
            boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
          }}
        >
          {/* Thumb knob */}
          <div
            ref={joystickKnobRef}
            style={{
              width: '42%',
              height: '42%',
              borderRadius: '50%',
              background: isJoystickActive
                ? 'linear-gradient(135deg, #00d67d 0%, #008751 100%)'
                : 'rgba(255, 255, 255, 0.25)',
              border: '2px solid rgba(255, 255, 255, 0.7)',
              transition: isJoystickActive ? 'none' : 'transform 0.15s ease-out',
              boxShadow: isJoystickActive ? '0 0 16px rgba(0,214,125,0.7)' : 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '11px',
              fontWeight: 800,
              color: '#ffffff',
            }}
          >
            MOVE
          </div>
        </div>
      </div>

      )}

      {/* C. Right side Action Buttons (Run toggle, Gestures, & Context Action) */}
      {/* Positioned by .mobile-actions-zone (absolute, bottom-right); also anchors the gestures popup. */}
      {walkingEnabled && (
      <div className="mobile-actions-zone">
        {/* Expanded Gestures Popup Menu */}
        {hasGestures && isGesturesOpen && (
          <div
            style={{
              position: 'absolute',
              bottom: '100%',
              right: '0',
              marginBottom: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              background: 'rgba(15, 23, 42, 0.92)',
              border: '1px solid rgba(0, 214, 125, 0.4)',
              borderRadius: '12px',
              padding: '8px',
              backdropFilter: 'blur(12px)',
              boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
              zIndex: 30,
              minWidth: '120px',
            }}
          >
            {supportedActions.wave && (
            <button
              {...tapProps(() => triggerGesture('wave'))}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: 'rgba(255, 255, 255, 0.08)',
                border: 'none',
                borderRadius: '8px',
                color: '#ffffff',
                padding: '8px 12px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span>👋</span>
              <span>Wave / Greet</span>
            </button>
            )}
            {supportedActions.wave && (
            <button
              {...tapProps(() => triggerGesture('thumbs_up'))}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: 'rgba(255, 255, 255, 0.08)',
                border: 'none',
                borderRadius: '8px',
                color: '#ffffff',
                padding: '8px 12px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span>👍</span>
              <span>Thumbs up</span>
            </button>
            )}
            {supportedActions.wave && (
            <button
              {...tapProps(() => triggerGesture('point'))}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: 'rgba(255, 255, 255, 0.08)',
                border: 'none',
                borderRadius: '8px',
                color: '#ffffff',
                padding: '8px 12px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span>👉</span>
              <span>Point</span>
            </button>
            )}
            {supportedActions.sit && (
            <button
              {...tapProps(() => triggerGesture('sit'))}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: 'rgba(255, 255, 255, 0.08)',
                border: 'none',
                borderRadius: '8px',
                color: '#ffffff',
                padding: '8px 12px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span>🪑</span>
              <span>Sit / Stand</span>
            </button>
            )}
          </div>
        )}

        {/* Gestures Drawer Toggle Button */}
        {hasGestures && (
        <button
          className={`action-circle-btn ${isGesturesOpen ? 'active' : ''}`}
          {...tapProps(() => setIsGesturesOpen((o) => !o))}
          title="Open character gestures menu"
        >
          <span style={{ fontSize: '16px', lineHeight: 1 }}>🎭</span>
          <span style={{ fontSize: '8px', marginTop: '2px', letterSpacing: '0.04em' }}>EMOTE</span>
        </button>
        )}

        {/* Camera view: first person (eye level) / third person */}
        <button
          className={`action-circle-btn ${camMode === 'first' ? 'active' : ''}`}
          {...tapProps(() => cameraMode.toggle())}
          data-testid="camera-toggle"
          aria-label={camMode === 'first' ? 'Switch to third-person view' : 'Switch to first-person view'}
          aria-pressed={camMode === 'first'}
          title="Camera view (C): first person / third person"
        >
          <span style={{ fontSize: '16px', lineHeight: 1 }}>{camMode === 'first' ? '👁' : '🎥'}</span>
          <span style={{ fontSize: '8px', marginTop: '2px', letterSpacing: '0.04em' }}>{camMode === 'first' ? '1ST' : '3RD'}</span>
        </button>

        {/* Sprint Toggle */}
        <button
          className={`action-circle-btn ${isRunning ? 'active' : ''}`}
          {...tapProps(toggleRun)}
          data-testid="sprint-toggle"
          aria-label="Sprint"
          aria-pressed={isRunning}
          title="Toggle Sprint / Walk"
          style={{ width: '56px', height: '56px' }}
        >
          <span style={{ fontSize: '16px', lineHeight: 1 }}>⚡</span>
          <span style={{ fontSize: '8px', marginTop: '2px', letterSpacing: '0.04em' }}>{isRunning ? 'SPRINT' : 'WALK'}</span>
        </button>

        {/* Action Button (only when the character has an action to perform) */}
        {hasGestures && (
        <button
          className={`action-circle-btn ${isActionActive ? 'active' : ''}`}
          onTouchStart={handleActionStart}
          onTouchEnd={handleActionEnd}
          onMouseDown={handleActionStart}
          onMouseUp={handleActionEnd}
          title="Perform contextual action / greeting"
        >
          <span style={{ fontSize: '16px', lineHeight: 1 }}>👋</span>
          <span style={{ fontSize: '8px', marginTop: '2px', letterSpacing: '0.04em' }}>ACTION</span>
        </button>
        )}
      </div>
      )}
    </div>
  );
};

