import React, { useState } from 'react';
import { WalletTransaction } from '@naija-life/shared';

interface WalletAppProps {
  balance: number;
  onSendMoney: (recipient: string, amount: number) => boolean;
  transactions: WalletTransaction[];
}

export const WalletApp: React.FC<WalletAppProps> = ({
  balance,
  onSendMoney,
  transactions,
}) => {
  const [recipient, setRecipient] = useState('Mama Chidi Provisions');
  const [amount, setAmount] = useState('1500');
  const [showConfirm, setShowConfirm] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<WalletTransaction | null>(null);

  const contacts = ['Mama Chidi Provisions', 'Tunde_V', 'Amina_Bello', 'Emeka_Abuja'];

  const handleInitiateTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (isNaN(num) || num <= 0) {
      alert('Enter a valid amount');
      return;
    }
    if (num > balance) {
      alert('Insufficient fictional funds! Current balance is ₦' + balance.toLocaleString());
      return;
    }
    setShowConfirm(true);
  };

  const handleConfirmTransfer = () => {
    const num = Number(amount);
    const success = onSendMoney(recipient, num);
    if (success) {
      const receipt: WalletTransaction = {
        id: 'tx_' + Date.now().toString().slice(-6),
        senderId: 'self',
        senderName: 'You',
        recipientId: 'rec_' + recipient,
        recipientName: recipient,
        amount: num,
        timestamp: Date.now(),
        description: 'P2P Transfer to ' + recipient,
        status: 'completed',
      };
      setLastReceipt(receipt);
      setShowConfirm(false);
      setAmount('');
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
          Fictional Prototype Balance
        </div>
        <div style={{ fontSize: '1.6rem', fontWeight: 800, marginTop: '2px', fontFamily: 'var(--font-display)' }}>
          ₦{balance.toLocaleString()}
        </div>
        <div style={{ fontSize: '0.66rem', color: '#a0dbbe', marginTop: '4px' }}>
          * Fictional in-game currency only. No real money value.
        </div>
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
            <span style={{ fontWeight: 700, color: '#00d67d', fontSize: '0.75rem' }}>✓ Payment Successful</span>
            <button
              onClick={() => setLastReceipt(null)}
              style={{ background: 'none', border: 'none', color: '#8e9ea9', cursor: 'pointer', fontSize: '0.8rem' }}
            >
              ✕
            </button>
          </div>
          <div style={{ fontSize: '0.72rem', marginTop: '4px' }}>
            Receipt #{lastReceipt.id} • Sent <b>₦{lastReceipt.amount.toLocaleString()}</b> to {lastReceipt.recipientName}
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

          <button type="submit" className="btn-primary" style={{ padding: '8px', fontSize: '0.78rem', marginTop: '4px' }}>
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
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.74rem' }}>{tx.recipientName}</div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)' }}>{tx.description}</div>
                </div>
                <div style={{ fontWeight: 700, color: '#f87171', fontSize: '0.78rem' }}>
                  -₦{tx.amount.toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
