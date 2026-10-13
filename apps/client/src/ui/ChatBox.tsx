import React, { useState } from 'react';

interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  channel: 'nearby' | 'system';
  time: string;
}

interface ChatBoxProps {
  isOpen: boolean;
  onToggle: () => void;
}

export const ChatBox: React.FC<ChatBoxProps> = ({ isOpen, onToggle }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'c1',
      sender: 'System',
      text: 'Demo chat: messages stay on this device and are not sent to other players.',
      channel: 'system',
      time: '14:40',
    },
    {
      id: 'c2',
      sender: 'Mama Chidi',
      text: 'Welcome to Wuse 2! Fresh plantain chips and drinks at the kiosk.',
      channel: 'nearby',
      time: '14:41',
    },
    {
      id: 'c3',
      sender: 'Tunde_V',
      text: 'How far everyone! Weather clear today in Abuja.',
      channel: 'nearby',
      time: '14:42',
    },
  ]);

  const [inputVal, setInputVal] = useState('');

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputVal.trim()) return;

    const newMsg: ChatMessage = {
      id: 'c_' + Date.now(),
      sender: 'You',
      text: inputVal.trim(),
      channel: 'nearby',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, newMsg]);
    setInputVal('');
  };

  // Opened from the HUD 💬 button; docked top-left so it never covers the joystick.
  if (!isOpen) return null;
  return (
    <div
      className="glass-panel ui-interactive"
      role="dialog"
      aria-label="Nearby chat (demo)"
      style={{
        position: 'absolute',
        top: 'calc(var(--safe-top) + var(--hud-top-height) + 10px)',
        left: 'calc(var(--safe-left) + 12px)',
        width: 'min(340px, calc(100vw - 24px))',
        height: 'min(240px, 45dvh)',
        transition: 'all 0.2s ease-out',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        zIndex: 45,
      }}
    >
      {/* Header */}
      <div
        onClick={onToggle}
        style={{
          padding: '8px 12px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          cursor: 'pointer',
          background: 'rgba(255,255,255,0.03)',
          borderBottom: isOpen ? '1px solid var(--color-border)' : 'none',
        }}
      >
        <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#00d67d' }}>
          💬 Nearby chat <span style={{ color: '#f5a623', fontWeight: 600 }}>(demo)</span>
        </span>
        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
          {isOpen ? '▼' : '▲'}
        </span>
      </div>

      {/* Expanded messages & input */}
      {isOpen && (
        <>
          <div style={{ flex: 1, padding: '10px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {messages.map((m) => (
              <div key={m.id} style={{ fontSize: '0.74rem' }}>
                <span
                  style={{
                    fontWeight: 700,
                    color: m.channel === 'system' ? '#f5a623' : m.sender === 'You' ? '#00d67d' : '#38bdf8',
                    marginRight: '6px',
                  }}
                >
                  [{m.sender}]:
                </span>
                <span style={{ color: '#e2e8f0' }}>{m.text}</span>
              </div>
            ))}
          </div>

          <form onSubmit={handleSend} style={{ display: 'flex', borderTop: '1px solid var(--color-border)' }}>
            <input
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder="Say something nearby..."
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                color: '#fff',
                padding: '8px 10px',
                fontSize: '0.76rem',
                outline: 'none',
              }}
            />
            <button
              type="submit"
              style={{
                background: 'var(--color-naija-green)',
                border: 'none',
                color: '#fff',
                padding: '0 12px',
                fontWeight: 700,
                fontSize: '0.74rem',
                cursor: 'pointer',
              }}
            >
              Send
            </button>
          </form>
        </>
      )}
    </div>
  );
};
