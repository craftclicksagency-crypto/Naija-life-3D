import React, { useEffect, useState } from 'react';
import { WalletTransaction } from '@naija-life/shared';
import { authoritativeGameClient, useAuthoritativeSession } from '../../gameplay/authoritativeGameClient';
import { SELF_ID } from '../../gameplay/demoEconomy';

export const WalletApp: React.FC = () => {
  const token = useAuthoritativeSession();
  const [balance, setBalance] = useState(0);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [recipient, setRecipient] = useState('Mama Chidi Provisions');
  const [amount, setAmount] = useState('1500');
  const [showConfirm, setShowConfirm] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<WalletTransaction | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    authoritativeGameClient.wallet().then((result) => { if (result.ok) { setBalance(result.balance); setTransactions(result.transactions); } else setError(result.message); }).catch(() => setError('Wallet service is unavailable.'));
  }, [token]);

  const contacts = ['Mama Chidi Provisions', 'Tunde_V', 'Amina_Bello', 'Emeka_Abuja'];

  const handleInitiateTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isInteger(num) || num <= 0) {
      setError('Enter a whole amount above ₦0.');
      return;
    }
    if (num > balance) {
      setError(`Not enough money. Your balance is ₦${balance.toLocaleString()}.`);
      return;
    }
    setError(null);
    setShowConfirm(true);
  };

  const handleConfirmTransfer = async () => {
    if (!token) { setError('Sign in to use the server wallet.'); return; }
    const result = await authoritativeGameClient.transfer(recipient, Number(amount));
    setShowConfirm(false);
    if (result.ok) {
      const tx: WalletTransaction = { id: result.transactionId, senderId: 'self', senderName: 'You', recipientId: recipient, recipientName: recipient, amount: Number(amount), timestamp: Date.now(), description: `Transfer to ${recipient}`, status: 'completed' };
      setLastReceipt(tx);
      setBalance(result.balance);
      setTransactions((current) => [tx, ...current]);
      setAmount('');
      setError(null);
    } else {
      setError(result.message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: '#fff', fontSize: '0.82rem' }}>
      {/* Wallet Balance Header */}
      <div
        style={{
          background: 'linear-gradient(135deg, #008751 0%, #004d2e 100%)',
          padding: '16px',
          borderRadius: '16px',
          marginBottom: '12px',
          boxShadow: '0 4px 16px rgba(0, 135, 81, 0.4)',
        }}
      >
        <div style={{ fontSize: '0.7rem', color: '#c2f0dc', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          Wallet
        </div>
        <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '2px', fontFamily: 'var(--font-display)' }}>
          ₦{balance.toLocaleString()}
        </div>
        <div style={{ fontSize: '0.66rem', color: '#a0dbbe', marginTop: '4px' }}>
          In-game money with no real-world value · saved with your game on this device.
        </div>
        {!token && <div style={{ marginTop: '10px', fontSize: '0.7rem', color: '#fbbf24' }}>Sign in to load your server wallet.</div>}
      </div>

      {/* Confirmation Modal */}
      {showConfirm && (
        <div
          style={{
            background: 'rgba(9, 13, 18, 0.95)',
            border: '1px solid #00d67d',
            borderRadius: '12px',
            padding: '14px',
            marginBottom: '12px',
          }}
        >
          <div style={{ fontWeight: 700, color: '#00d67d', marginBottom: '6px' }}>
            Confirm ₦ Transfer
          </div>
          <p style={{ fontSize: '0.76rem', color: '#cbd5e1', marginBottom: '8px' }}>
            Transfer <b>₦{Number(amount).toLocaleString()}</b> to <b>{recipient}</b>?
          </p>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              className="btn-secondary"
              onClick={() => setShowConfirm(false)}
              style={{ flex: 1, padding: '6px', fontSize: '0.74rem' }}
            >
              Cancel
            </button>
            <button
              className="btn-primary"
              onClick={handleConfirmTransfer}
              style={{ flex: 1, padding: '6px', fontSize: '0.74rem' }}
            >
              Confirm Send
            </button>
          </div>
        </div>
      )}

      {/* Latest Receipt Card */}
      {lastReceipt && (
        <div
          style={{
            background: 'rgba(0, 214, 125, 0.12)',
            border: '1px solid #00d67d',
            borderRadius: '10px',
            padding: '10px',
            marginBottom: '12px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 700, color: '#00d67d', fontSize: '0.75rem' }}>{lastReceipt.recipientId === SELF_ID ? '✓ Money added' : '✓ Payment Successful'}</span>
            <button
              onClick={() => setLastReceipt(null)}
              style={{ background: 'none', border: 'none', color: '#8e9ea9', cursor: 'pointer', fontSize: '0.8rem' }}
            >
              ✕
            </button>
          </div>
          <div style={{ fontSize: '0.72rem', marginTop: '4px' }}>
            Receipt #{lastReceipt.id} • {lastReceipt.recipientId === SELF_ID ? <>Received <b>₦{lastReceipt.amount.toLocaleString()}</b> from {lastReceipt.senderName}</> : <>Sent <b>₦{lastReceipt.amount.toLocaleString()}</b> to {lastReceipt.recipientName}</>}
          </div>
        </div>
      )}

      {/* Send Money Form */}
      <div style={{ background: 'rgba(255,255,255,0.04)', padding: '12px', borderRadius: '12px', marginBottom: '12px' }}>
        <div style={{ fontWeight: 700, fontSize: '0.8rem', marginBottom: '8px', color: '#00d67d' }}>
          Send Fictional ₦
        </div>
        <form onSubmit={handleInitiateTransfer} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div>
            <label style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '2px' }}>
              Recipient Lookup
            </label>
            <select
              className="form-input"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              style={{ padding: '6px 10px', fontSize: '0.78rem' }}
            >
              {contacts.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '2px' }}>
              Amount (₦)
            </label>
            <input
              className="form-input"
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 2000"
              style={{ padding: '6px 10px', fontSize: '0.78rem' }}
              required
            />
          </div>

          {error && (
            <div role="alert" style={{ fontSize: '0.72rem', color: '#f87171' }}>
              {error}
            </div>
          )}
          <button type="submit" className="btn-primary" style={{ padding: '8px', fontSize: '0.78rem', marginTop: '4px', minHeight: 44 }}>
            Review Payment →
          </button>
        </form>
      </div>

      {/* Transaction History */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        <div style={{ fontWeight: 700, fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '6px' }}>
          Recent Activity
        </div>
        {transactions.length === 0 ? (
          <div style={{ fontSize: '0.72rem', color: '#64748b', fontStyle: 'italic', textAlign: 'center', padding: '10px' }}>
            No transactions yet
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {transactions.map((tx) => (
              <div
                key={tx.id}
                style={{
                  background: 'rgba(0,0,0,0.3)',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.74rem' }}>{tx.recipientId === SELF_ID ? tx.senderName : tx.recipientName}</div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)' }}>{tx.description}</div>
                  <div style={{ fontSize: '0.58rem', color: '#64748b' }}>
                    {new Date(tx.timestamp).toLocaleTimeString()} · {tx.id}
                  </div>
                </div>
                <div style={{ fontWeight: 700, color: tx.recipientId === SELF_ID ? '#00d67d' : '#f87171', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                  {tx.recipientId === SELF_ID ? '+' : '−'}₦{tx.amount.toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
