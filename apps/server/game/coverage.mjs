/**
 * Every way money moves in the game, and what the server does about it (INT-02). No player may be switched to the
 * server's wallet while anything they can reach is neither here as `server` nor switched off (`off`, with the reason).
 * economy.test.mjs fails when the game gains a money function, or a file that uses one, that this list does not name.
 *
 * `server`: the actions that do it. No screen of the game calls them yet (docs/API_INTEGRATION_CONTRACT.md).
 */
export const DEVICE_FUNCTIONS = Object.freeze({
  startOrigin: { server: ['origin.choose'] },
  deliverParcel: { server: ['job.accept', 'job.collect', 'job.deliver', 'activity.deliver'] },
  checkout: { server: ['shop.checkout'] },
  servicePurchase: { server: ['shop.checkout'] },
  payForService: { server: ['service.buy', 'tip.give', 'music.record', 'music.promote'] },
  creditEarnings: { server: ['mission.step', 'music.claim'], off: 'The federal allocation is not paid: the presidency is not on the server.' },
  chargeOnce: { server: ['home.rent', 'home.buy', 'home.pay', 'property.buy', 'vehicle.buy'], off: 'Taxi fares stay off until boarding, movement and arrival are verified.' },
  refundOnce: { server: ['taxi.cancel'], off: 'Only taxis refund; they are off.' },
  testTopUp: { off: 'Development builds only; there is no such action on the server.' },
  buyOutfit: { server: ['outfit.buy'] },
  tipCash: { server: ['tip.give'] },
  placeRestaurantOrder: { server: ['restaurant.order'] },
  sendMoney: { server: ['transfer.prepare', 'transfer.confirm'], off: 'Sending to a typed name is not offered; only to a friend.' },
});

/** Client files that move money through those functions, and the feature each one is. */
export const CLIENT_FILES = Object.freeze({
  'gameplay/armory.ts': ['weapons', 'firearm_licence'], 'gameplay/cashTip.ts': ['tips'], 'gameplay/dealership.ts': ['cars'],
  'gameplay/government.ts': ['rally', 'federal_allocation'], 'gameplay/interactions.ts': ['parcel'],
  'gameplay/landmarkActions.ts': ['tips', 'vip_table', 'contracts'], 'gameplay/localTransport.ts': ['taxi'], 'gameplay/missions.ts': ['missions', 'crew'],
  'gameplay/naijaBeats.ts': ['music'], 'gameplay/propertyOwnership.ts': ['properties'], 'gameplay/romance.ts': ['dates', 'wedding'],
  'gameplay/services.ts': ['shops'], 'gameplay/underworld.ts': ['ransom', 'ground_tax'], 'ui/phone/GistApp.tsx': ['sponsored_post'],
});

const on = (...actions) => ({ state: 'server', actions });
const off = (reason) => ({ state: 'off', reason });
export const FEATURES = Object.freeze({
  starting_money: on('origin.choose', 'guest.convert'),
  shops: on('shop.checkout', 'item.use', 'needs.eat', 'home.store', 'home.take'),
  restaurant: on('restaurant.order', 'restaurant.eat', 'restaurant.pack'),
  clothes: on('outfit.buy'),
  tips: on('tip.give'),
  vip_table: on('service.buy'), sponsored_post: on('service.buy'), crew: on('service.buy'), rally: on('service.buy'),
  firearm_licence: on('service.buy'), weapons: on('service.buy'), dates: on('service.buy'), wedding: on('service.buy', 'family.add'),
  ransom: on('service.buy'), ground_tax: on('service.buy'),
  music: on('music.record', 'music.promote', 'music.claim'),
  homes: on('home.rent', 'home.buy', 'home.pay', 'home.help_rent'),
  properties: on('property.buy'), cars: on('vehicle.buy'),
  parcel: on('job.accept', 'job.collect', 'job.deliver'), parcel_for_two: on('activity.deliver'),
  tailor: on('business.open', 'business.fabric', 'order.deliver'),
  missions: on('mission.start', 'mission.step', 'mission.cancel'), contracts: on('mission.start', 'mission.step'),
  transfers: on('transfer.prepare', 'transfer.confirm', 'transfer.cancel'),
  federal_allocation: off('The presidency is not on the server, so it cannot check who may claim it (D3).'),
  taxi: off('Fares are off until boarding, movement and arrival are verified.'),
  salaries: off('Later: kept in the roadmap (D7).'),
  vehicle_rentals: off('Later: kept in the roadmap (D8).'),
  real_money_music_upload: off('No real payment can be verified yet (D6).'),
  test_top_up: off('Development builds of the device game only.'),
});
