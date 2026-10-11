/**
 * Prototype Domain Contracts for Economy, Jobs, Events, and Moderation
 */

export interface WalletTransaction {
  id: string;
  senderId: string;
  senderName: string;
  recipientId: string;
  recipientName: string;
  amount: number;
  timestamp: number;
  description: string;
  status: 'completed' | 'pending' | 'failed';
}

export interface JobListing {
  id: string;
  title: string;
  employer: string;
  location: string;
  payout: number; // e.g. ₦3,500
  estimatedMinutes: number;
  description: string;
  cancellationTerms: string;
  status: 'available' | 'in_progress' | 'completed';
}

export interface SocietyEvent {
  id: string;
  title: string;
  venue: string;
  dateTime: string;
  description: string;
  isPrivate: boolean;
  capacity: number;
  rsvps: number;
  admissionFee: number; // Fictional fee (₦0 for prototype)
  isUserRsvpd: boolean;
}

export interface HomeGuest {
  id: string;
  guestName: string;
  relationship: 'Friend' | 'Associate' | 'Visitor';
  canEnter: boolean;
  isInsideNow: boolean;
}

export interface ModerationCase {
  id: string;
  reporterName: string;
  targetUser: string;
  category: 'Harassment' | 'Economy Exploit' | 'Impersonation' | 'Griefing';
  description: string;
  timestamp: string;
  status: 'Open' | 'Reviewed' | 'Dismissed';
}
