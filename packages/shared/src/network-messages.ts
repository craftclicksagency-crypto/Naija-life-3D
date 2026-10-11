/**
 * Shared Network Message Contracts (for Developer 2 Milestone 2 review)
 * Defines the client-to-server and server-to-client contracts.
 */

import { MovementInput, PlayerTransform } from './movement';
import { CharacterProfile, CharacterId } from './character';

export interface ClientJoinRoomRequest {
  roomId: string;
  characterId: string;
}

export interface ClientMovementMessage {
  input: MovementInput;
  estimatedPosition: PlayerTransform['position'];
}

export interface ServerPlayerJoinedMessage {
  player: CharacterProfile;
  transform: PlayerTransform;
  isSelf: boolean;
}

export interface ServerPlayerMovedMessage {
  characterId: CharacterId;
  transform: PlayerTransform;
  lastProcessedSequence: number;
  serverTimestamp: number;
}

export interface ServerPlayerLeftMessage {
  characterId: CharacterId;
  reason?: string;
}

export interface ServerWorldStateSync {
  tick: number;
  players: Record<CharacterId, PlayerTransform>;
}
