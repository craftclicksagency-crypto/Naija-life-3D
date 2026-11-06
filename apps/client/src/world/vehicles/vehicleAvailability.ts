/**
 * Vehicle models are withheld from gameplay until replacement models are approved and imported
 * (docs/abuja/vehicle-import-pipeline.md). While this is false no car is drawn, collides or can be
 * entered, in Abuja Estate or Wuse II; the registry, placements, occupancy, driving physics and
 * the Wuse II drivable-road data all stay in place, so turning it back on restores the system.
 * The dev vehicle preview (?vehiclePreview) still shows the existing models for the audit.
 */
export const VEHICLE_MODELS_ACTIVE = false;
