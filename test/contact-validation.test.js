import test from 'node:test';
import assert from 'node:assert/strict';

import {
    realEmailAddressInvalidMessage,
    tenDigitPhoneInvalidMessage,
    validateRealEmailAddress,
    validateTenDigitPhoneNo,
} from '../src/api/v1/helper/common/contactValidation.helper.js';

test('validateRealEmailAddress rejects local placeholder domains', () => {
    const result = validateRealEmailAddress('owner.northwind@rideswift.local');

    assert.equal(result.ok, false);
    assert.equal(result.message, realEmailAddressInvalidMessage);
});

test('validateRealEmailAddress accepts real email addresses', () => {
    const result = validateRealEmailAddress('owner.northwind@rideswift.com');

    assert.equal(result.ok, true);
    assert.equal(result.value, 'owner.northwind@rideswift.com');
});

test('validateTenDigitPhoneNo accepts exactly 10 digits', () => {
    const result = validateTenDigitPhoneNo('999-000-1111');

    assert.equal(result.ok, true);
    assert.equal(result.value, '9990001111');
});

test('validateTenDigitPhoneNo rejects invalid length numbers', () => {
    const result = validateTenDigitPhoneNo('999000111');

    assert.equal(result.ok, false);
    assert.equal(result.message, tenDigitPhoneInvalidMessage);
});
