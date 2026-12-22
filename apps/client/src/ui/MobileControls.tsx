import { cameraMode, useCameraMode } from '../engine/camera/cameraMode';
import React, { useRef, useState, useEffect } from 'react';
import { tapProps } from './touchTap';
import { inputManager } from '../engine/input/InputManager';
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
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [isRunning, setIsRunning] = useState(false);
  const [isActionActive, setIsActionActive] = useState(false);

  const activeTouchIdRef = useRef<number | null>(null);
  const baseCenterRef = useRef<{ x: number; y: number } | null>(null);

  // Camera touch tracking
  const cameraTouchIdRef = useRef<number | null>(null);
  const cameraLastPosRef = useRef<{ x: number; y: number } | null>(null);

  const JOYSTICK_MAX_RADIUS = 46; // pixels

  // 1. Virtual Joystick Touch Handlers
  // Walking controls hidden (e.g. seated in a car): drop any joystick touch in progress.
  useEffect(() => {
    if (walkingEnabled) return;
    activeTouchIdRef.current = null;
    baseCenterRef.current = null;
    setIsJoystickActive(false);
    setKnobOffset({ x: 0, y: 0 });
  }, [walkingEnabled]);

  // No preventDefault in these handlers: React's touch listeners are passive (the call would only log an
  // error); page scrolling and zooming are already stopped by touch-action: none on these zones.
  const handleJoystickTouchStart = (e: React.TouchEvent) => {
    if (activeTouchIdRef.current !== null) return;

    const touch = e.changedTouches[0];
    activeTouchIdRef.current = touch.identifier;

    if (joystickBaseRef.current) {
      const rect = joystickBaseRef.current.getBoundingClientRect();
      baseCenterRef.current = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
    }

    setIsJoystickActive(true);
    inputManager.isTouchActive = true;
    updateJoystickPos(touch.clientX, touch.clientY);
  };

  const handleJoystickTouchMove = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i];
      if (touch.identifier === activeTouchIdRef.current) {
        updateJoystickPos(touch.clientX, touch.clientY);
        break;
      }
    }
  };

  const handleJoystickTouchEnd = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === activeTouchIdRef.current) {
        activeTouchIdRef.current = null;
        baseCenterRef.current = null;
        setIsJoystickActive(false);
        setKnobOffset({ x: 0, y: 0 });
        inputManager.joystickVector = { x: 0, y: 0 };
        inputManager.isTouchActive = false;
        break;
      }
    }
  };

  const updateJoystickPos = (clientX: number, clientY: number) => {
    if (!baseCenterRef.current) return;

    const dx = clientX - baseCenterRef.current.x;
    const dy = clientY - baseCenterRef.current.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist <= JOYSTICK_MAX_RADIUS) {
      setKnobOffset({ x: dx, y: dy });
      inputManager.joystickVector = {
        x: dx / JOYSTICK_MAX_RADIUS,
        y: dy / JOYSTICK_MAX_RADIUS,
      };
    } else {
      const clampedX = (dx / dist) * JOYSTICK_MAX_RADIUS;
      const clampedY = (dy / dist) * JOYSTICK_MAX_RADIUS;
      setKnobOffset({ x: clampedX, y: clampedY });
      inputManager.joystickVector = {
        x: clampedX / JOYSTICK_MAX_RADIUS,
        y: clampedY / JOYSTICK_MAX_RADIUS,
      };
    }
  };

  // 2. Camera Touch Drag Handlers
  const handleCameraTouchStart = (e: React.TouchEvent) => {
    if (cameraTouchIdRef.current !== null) return;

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

  const triggerJump = () => {
    inputManager.jumpRequested = true;
  };

  // Clear on window blur / unmount
  useEffect(() => {
    return () => {
      activeTouchIdRef.current = null;
      cameraTouchIdRef.current = null;
    };
  }, []);

  const [isGesturesOpen, setIsGesturesOpen] = useState(false);

  // Trigger quick gesture
  const triggerGesture = (action: 'wave' | 'sit' | 'stand') => {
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
            width: '124px',
            height: '124px',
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
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              background: isJoystickActive
                ? 'linear-gradient(135deg, #00d67d 0%, #008751 100%)'
                : 'rgba(255, 255, 255, 0.25)',
              border: '2px solid rgba(255, 255, 255, 0.7)',
              transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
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
          style={{ width: '52px', height: '52px' }}
        >
          <span style={{ fontSize: '18px' }}>🎭</span>
          <span style={{ fontSize: '9px', marginTop: '2px' }}>EMOTE</span>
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
          style={{ width: '52px', height: '52px' }}
        >
          <span style={{ fontSize: '18px' }}>{camMode === 'first' ? '👁' : '🎥'}</span>
          <span style={{ fontSize: '9px', marginTop: '2px' }}>{camMode === 'first' ? '1ST' : '3RD'}</span>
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
          <span style={{ fontSize: '18px' }}>⚡</span>
          <span style={{ fontSize: '9px', marginTop: '2px' }}>{isRunning ? 'SPRINT' : 'WALK'}</span>
        </button>

        {/* Dedicated jump control: one-shot, grounded-only physics impulse. */}
        <button
          className="action-circle-btn"
          {...tapProps(triggerJump)}
          data-testid="jump-button"
          aria-label="Jump"
          title="Jump"
          style={{ width: '56px', height: '56px' }}
        >
          <span style={{ fontSize: '18px' }}>⬆️</span>
          <span style={{ fontSize: '9px', marginTop: '2px' }}>JUMP</span>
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
          <span style={{ fontSize: '18px' }}>👋</span>
          <span style={{ fontSize: '9px', marginTop: '2px' }}>ACTION</span>
        </button>
        )}
      </div>
      )}
    </div>
  );
};

