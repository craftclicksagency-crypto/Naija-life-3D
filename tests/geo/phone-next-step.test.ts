import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextStep } from '../../apps/client/src/ui/phone/nextStep.ts';

// The phone's Today card follows Hustler chapter 1 in order, from the real delivery-job state.
test('the next-step card follows chapter 1: job, collect, deliver, first salary, first ride, Wuse II', () => {
  const wage = 3500;
  const first = nextStep('available', wage, 'abuja-estate');
  assert.equal(first.app, 'jobs');
  assert.match(first.body, /Mama Chidi/);
  assert.match(first.body, /₦3,500/);
  assert.equal(nextStep('cancelled', wage, 'abuja-estate').title, first.title, 'a cancelled run offers the job again');
  assert.equal(nextStep('accepted', wage, 'abuja-estate').title, 'Collect the parcel');
  assert.equal(nextStep('collected', wage, 'abuja-estate').title, 'Deliver the parcel');
  assert.match(nextStep('collected', wage, 'new-dawn').body, /parcel desk/, 'a new player delivers inside New Dawn');
  assert.equal(nextStep('delivered', wage, 'new-dawn').app, 'rides', 'and rides into Wuse II from there');
  const paid = nextStep('delivered', wage, 'abuja-estate');
  assert.equal(paid.app, 'rides');
  assert.match(paid.title, /₦3,500/);
  assert.match(paid.body, /Wuse II/);
  const arrived = nextStep('delivered', wage, 'wuse-2');
  assert.equal(arrived.app, 'locations');
  assert.equal(arrived.title, 'Welcome to Wuse II');
});
