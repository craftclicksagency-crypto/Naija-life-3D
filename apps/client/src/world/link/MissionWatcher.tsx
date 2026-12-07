import React, { useEffect, useRef } from 'react';
import { missions, useMissions } from '../../gameplay/missions';
import { convoy } from '../../gameplay/convoy';
import { vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { drivingState } from '../../gameplay/vehicleDriving';
import { registerInteractable } from '../../gameplay/interactions';
import { waypoint } from '../waypoint';
import { localPlayerMotion } from '../../engine/playerMotion';
import { playerEvents } from '../../engine/playerEvents';
import { activeLocation, useActiveLocation } from '../activeLocation';
import type { AreaId } from './networkStore';

/**
 * Connects live game events (boarding a vehicle, pulling into convoy formation,
 * escorting the convoy, parking in the escort bay, collecting/delivering items,
 * performing on stage, and interacting with objective markers) to the ordered
 * mission objective engine in `missionsCore.ts`.
 */
export const MissionWatcher: React.FC = () => {
  const mState = useMissions();
  const loc = useActiveLocation();
  const current = missions.currentObjective();
  const stepId = current?.step.id ?? null;
  const stepKind = current?.step.kind ?? null;
  const stepDest = current?.dest ?? null;
  const stepRadius = current?.step.radius ?? 14;
  const stepActionLabel = current?.step.actionLabel ?? current?.step.label ?? 'Complete Objective';
  const stageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 0. Sync convoy lifecycle with `fac_pol_escort`
  useEffect(() => {
    if (mState.activeMissionId !== 'fac_pol_escort') {
      convoy.clear();
      return;
    }
    const c = convoy.get();
    if (stepKind === 'enter_vehicle' || stepKind === 'formation') {
      if (!c.active || c.missionId !== 'fac_pol_escort' || c.phase === 'arrived') {
        convoy.stage('fac_pol_escort');
      }
    } else if (stepKind === 'escort_convoy') {
      if (!c.active || c.missionId !== 'fac_pol_escort') {
        convoy.stage('fac_pol_escort');
      }
      if (convoy.get().phase === 'staging') {
        convoy.depart();
      }
    } else if (stepKind === 'park_in_bay') {
      if (!c.active || c.missionId !== 'fac_pol_escort' || c.phase !== 'arrived') {
        convoy.placeArrived('fac_pol_escort');
      }
    }
  }, [mState.activeMissionId, stepId, stepKind]);

  // 1. Vehicle boarding event -> advances `enter_vehicle` steps
  useEffect(() => {
    if (!mState.activeMissionId || stepKind !== 'enter_vehicle') return;
    const checkBoarded = () => {
      const occ = vehicleOccupancy.get().occupied;
      if (!occ) return;
      const p = localPlayerMotion.position;
      const res = missions.recordEvent({
        type: 'enter_vehicle',
        vehicleId: occ.instanceId,
        districtId: activeLocation.get().id,
        x: p.x,
        z: p.z,
      });
      if (res.ok && res.advanced && res.message) {
        playerEvents.emit({ type: 'notice', text: res.message });
      }
    };
    checkBoarded();
    return vehicleOccupancy.subscribe(checkBoarded);
  }, [mState.activeMissionId, stepId, stepKind]);

  // 2. Convoy formation polling -> advances `formation` step once player pulls up in vehicle
  useEffect(() => {
    if (!mState.activeMissionId || stepKind !== 'formation') return;
    let warnedVehicle = false;
    const t = setInterval(() => {
      if (activeLocation.get().phase !== 'ready') return;
      const p = localPlayerMotion.position;
      const inVehicle = Boolean(vehicleOccupancy.get().occupied);
      const res = missions.recordEvent({
        type: 'formation_ready',
        districtId: activeLocation.get().id,
        x: p.x,
        z: p.z,
        inVehicle,
      });
      if (res.ok && res.advanced) {
        warnedVehicle = false;
        convoy.depart();
        if (res.message) playerEvents.emit({ type: 'notice', text: res.message });
      } else if (!res.ok && res.reason === 'vehicle_required' && !warnedVehicle) {
        warnedVehicle = true;
        playerEvents.emit({ type: 'notice', text: res.message });
      }
    }, 200);
    return () => clearInterval(t);
  }, [mState.activeMissionId, stepId, stepKind, loc.id]);

  // 3. Convoy escort monitoring -> regroup waypoint & HUD notices when falling behind
  useEffect(() => {
    if (!mState.activeMissionId || stepKind !== 'escort_convoy') return;
    let lastPhase = convoy.get().phase;
    const t = setInterval(() => {
      if (activeLocation.get().phase !== 'ready') return;
      const c = convoy.get();
      if (!c.active) return;
      const area = activeLocation.get().id as AreaId;
      if (c.phase === 'holding' || c.phase === 'slowing') {
        const pose = convoy.poseInArea(area);
        waypoint.set({
          x: pose.x,
          z: pose.z,
          label: 'Regroup with Candidate Convoy',
          districtId: area,
        });
        if (c.phase !== lastPhase) {
          playerEvents.emit({
            type: 'notice',
            text:
              c.phase === 'holding'
                ? 'Convoy holding ahead — drive up to the Candidate flagship to resume!'
                : 'Falling behind — speed up to stay in escort formation.',
          });
        }
      } else if (c.phase === 'moving' && lastPhase !== 'moving') {
        if (stepDest) {
          waypoint.set({
            x: stepDest.x,
            z: stepDest.z,
            label: stepDest.label,
            districtId: stepDest.districtId,
          });
        }
        playerEvents.emit({ type: 'notice', text: 'Back in formation — escorting convoy to Aminu Kano Crescent.' });
      }
      lastPhase = c.phase;
    }, 500);
    return () => clearInterval(t);
  }, [mState.activeMissionId, stepId, stepKind, stepDest, loc.id]);

  // 4. Park in escort bay polling -> completes `park_in_bay` once stopped in the marked bay
  useEffect(() => {
    if (!mState.activeMissionId || stepKind !== 'park_in_bay') return;
    const t = setInterval(() => {
      if (activeLocation.get().phase !== 'ready') return;
      const p = localPlayerMotion.position;
      const inVehicle = Boolean(vehicleOccupancy.get().occupied);
      const speed = drivingState.speed;
      if (!inVehicle || Math.abs(speed) > 0.8) return;
      const res = missions.recordEvent({
        type: 'park_in_bay',
        districtId: activeLocation.get().id,
        x: p.x,
        z: p.z,
        inVehicle,
        speed,
      });
      if (res.ok && res.completed && res.message) {
        playerEvents.emit({ type: 'notice', text: res.message });
      }
    }, 200);
    return () => clearInterval(t);
  }, [mState.activeMissionId, stepId, stepKind, loc.id]);

  // 5. Position polling -> advances `reach_location` steps (enforcing district, radius, and vehicle requirement)
  useEffect(() => {
    if (!mState.activeMissionId || stepKind !== 'reach_location') return;
    let warnedVehicle = false;
    const t = setInterval(() => {
      if (activeLocation.get().phase !== 'ready') return;
      const p = localPlayerMotion.position;
      const inVehicle = Boolean(vehicleOccupancy.get().occupied);
      const res = missions.recordEvent({
        type: 'position',
        districtId: activeLocation.get().id,
        x: p.x,
        z: p.z,
        inVehicle,
      });
      if (res.ok && res.advanced && res.message) {
        warnedVehicle = false;
        playerEvents.emit({ type: 'notice', text: res.message });
      } else if (!res.ok && res.reason === 'vehicle_required' && !warnedVehicle) {
        warnedVehicle = true;
        playerEvents.emit({ type: 'notice', text: res.message });
      }
    }, 250);
    return () => clearInterval(t);
  }, [mState.activeMissionId, stepId, stepKind, loc.id]);

  // 6. World interactable -> registers `interact-mission_objective` for on-site actions
  useEffect(() => {
    const isInteractable =
      stepKind === 'interact_objective' ||
      stepKind === 'collect_item' ||
      stepKind === 'deliver_item' ||
      stepKind === 'stage_perform';
    if (!mState.activeMissionId || !isInteractable || !stepId || !stepDest) return;

    const icon =
      stepKind === 'collect_item'
        ? '📦'
        : stepKind === 'deliver_item'
          ? '🤝'
          : stepKind === 'stage_perform'
            ? '🎤'
            : '🎯';

    return registerInteractable({
      id: 'mission_objective',
      label: () => stepActionLabel,
      icon,
      s: 0,
      u: 0,
      radius: stepRadius,
      priority: 15,
      location: stepDest.districtId,
      at: () => [stepDest.x, stepDest.z],
      available: () => missions.currentObjective()?.step.id === stepId,
      run: (x, z) => {
        const districtId = activeLocation.get().id;
        const inVehicle = Boolean(vehicleOccupancy.get().occupied);

        if (stepKind === 'stage_perform') {
          if (stageTimerRef.current) {
            return { toast: { ok: true, text: '🎤 Live set in progress — keep the crowd hyped!' } };
          }
          playerEvents.emit({ type: 'notice', text: '🎤 Performing live set... hold the stage!' });
          stageTimerRef.current = setTimeout(() => {
            stageTimerRef.current = null;
            const livePos = localPlayerMotion.position;
            const res = missions.recordEvent({
              type: 'stage_complete',
              objectiveId: stepId,
              districtId: activeLocation.get().id,
              x: livePos.x,
              z: livePos.z,
            });
            if (res.ok && res.message) {
              playerEvents.emit({ type: 'notice', text: res.message });
            } else if (!res.ok) {
              playerEvents.emit({ type: 'notice', text: res.message });
            }
          }, 2200);
          return { toast: { ok: true, text: '🎤 Live set started — finishing in 2s!' } };
        }

        const res = missions.recordEvent({
          type: 'interact',
          objectiveId: stepId,
          districtId,
          x,
          z,
          inVehicle,
        });

        if (res.ok) {
          return res.message ? { toast: { ok: true, text: res.message } } : {};
        }
        return { toast: { ok: false, text: res.message } };
      },
    });
  }, [mState.activeMissionId, stepId, stepKind, stepDest, stepRadius, stepActionLabel]);

  // Clear any pending stage timer if mission changes or unmounts
  useEffect(() => {
    return () => {
      if (stageTimerRef.current) {
        clearTimeout(stageTimerRef.current);
        stageTimerRef.current = null;
      }
    };
  }, [mState.activeMissionId, stepId]);

  return null;
};
