import { randomUUID } from 'node:crypto';
import { taxiQuote } from '../../../packages/shared/src/transport.ts';

// Internal only. Never pass an HTTP body here. The ride ID, measured road length
// and terminal event must come from the authoritative route/driver simulation.
// Run within createDatabase.transaction so deferred ledger FKs commit atomically.
export async function settleTaxi(client, account, rideId, event, routeM) {
  if (!account || account.deletedAt) throw new Error('inactive_account');
  const {rows:[ride]} = await client.query(
    'SELECT * FROM taxi_settlements WHERE ride_id=$1 AND account_id=$2 FOR UPDATE',
    [rideId,account.id]);
  const post = (amount, description) => {
    const id = 'tx_' + randomUUID();
    account.wallet += amount;
    account.transactions.unshift({id,amount,type:amount > 0 ? 'credit' : 'debit',description,timestamp:Date.now()});
    return id;
  };
  if (event === 'board') {
    // Release gate at the ledger boundary, including legacy internal callers.
    const {rows:[gate]}=await client.query(`SELECT current_database()='naija_disposable'
      AND inet_server_addr()='127.0.0.1'::inet
      AND current_schema() ~ '^test_[0-9a-f]{32}$' AS isolated`);
    if (!gate.isolated) throw new Error('charging_disabled');
    if (!Number.isFinite(routeM) || routeM <= 0) throw new Error('invalid_route');
    if (ride) {
      if (ride.route_m !== routeM) throw new Error('ride_conflict');
      return ride.status;
    }
    if (account.streetSeat || account.vehicleOccupancy) throw new Error('vehicle_occupied');
    const {fare} = taxiQuote(routeM);
    if (!Number.isSafeInteger(fare) || fare <= 0) throw new Error('invalid_fare');
    if (account.wallet < fare) throw new Error('insufficient_funds');
    const debit = post(-fare,'Taxi fare');
    await client.query(`INSERT INTO taxi_settlements(ride_id,account_id,route_m,fare,status,debit_id)
      VALUES($1,$2,$3,$4,'paid',$5)`,[rideId,account.id,routeM,fare,debit]);
    return 'paid';
  }
  if (!ride) throw new Error('unknown_ride');
  if (event !== 'failed' && event !== 'arrived') throw new Error('invalid_ride_event');
  const status = event === 'failed' ? 'refunded' : 'completed';
  if (ride.status === status) return status;
  if (ride.status !== 'paid') throw new Error('ride_closed');
  const refund = event === 'failed' ? post(Number(ride.fare),'Taxi refund') : null;
  await client.query(`UPDATE taxi_settlements SET status=$3,refund_id=$4,closed_at=clock_timestamp()
    WHERE ride_id=$1 AND account_id=$2`,[rideId,account.id,status,refund]);
  return status;
}
