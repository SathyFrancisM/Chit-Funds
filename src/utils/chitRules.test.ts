import { describe, expect, it } from 'vitest';
import { assertChitConfiguration, CHIT_DURATION_MONTHS, MAX_CHIT_MEMBERS } from './chitRules';

describe('chit configuration rules', () => {
  it('accepts a 21-month chit with 20 seats and no more than 20 members', () => {
    expect(() => assertChitConfiguration(CHIT_DURATION_MONTHS, MAX_CHIT_MEMBERS, 20)).not.toThrow();
  });

  it('rejects a duration other than 21 months', () => {
    expect(() => assertChitConfiguration(20, MAX_CHIT_MEMBERS)).toThrow('fixed at 21 months');
  });

  it('rejects a capacity other than 20 seats', () => {
    expect(() => assertChitConfiguration(CHIT_DURATION_MONTHS, 21)).toThrow('capacity of 20 members');
  });

  it('rejects enrolling a 21st member', () => {
    expect(() => assertChitConfiguration(CHIT_DURATION_MONTHS, MAX_CHIT_MEMBERS, 21)).toThrow(
      'cannot have more than 20 members'
    );
  });
});
