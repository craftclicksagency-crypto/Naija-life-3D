import React from 'react';

interface LoadingOverlayProps {
  isLoading: boolean;
}

export const LoadingOverlay: React.FC<LoadingOverlayProps> = ({ isLoading }) => {
  if (!isLoading) return null;

  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        background: 'radial-gradient(circle at center, #0e151e 0%, #06090d 100%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100,
        color: '#ffffff',
        fontFamily: 'var(--font-body)',
      }}
    >
      <div
        style={{
          width: '54px',
          height: '54px',
          borderRadius: '50%',
          border: '4px solid rgba(0, 135, 81, 0.2)',
          borderTopColor: '#00d67d',
          animation: 'spin 0.8s linear infinite',
          marginBottom: '20px',
        }}
      />
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', fontWeight: 800, marginBottom: '6px' }}>
        Naija Life <span style={{ color: '#00d67d' }}>3D</span>
      </h2>
      <p style={{ fontSize: '0.82rem', color: '#8e9ea9', letterSpacing: '0.04em' }}>
        INITIALISING WUSE 2 TEST SCENE...
      </p>
      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};
