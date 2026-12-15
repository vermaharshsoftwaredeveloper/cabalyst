import dotenv from 'dotenv';
dotenv.config();
import jwt from 'jsonwebtoken';
import http from 'http';
import prisma from '../src/api/v1/config/db.js';

const TEST_USER_ID = 'a791c52a-fc4b-4c01-8e8f-f1ee2042d654';
const MERCHANT_ID = '297c95a0-9fe7-4816-ab96-a028ced32b99';

function makeRequest({ path, method = 'GET', token, body = null }) {
  return new Promise((resolve, reject) => {
    const headers = {
      'Authorization': 'Bearer ' + token,
      'x-merchant-id': MERCHANT_ID,
    };
    if (body) {
      headers['Content-Type'] = 'application/json';
    }

    const req = http.request({
      hostname: 'localhost',
      port: 8000,
      path,
      method,
      headers,
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function testHttpLockout() {
  console.log('=== TEST HTTP LOCKOUT & RECOVERY FLOW ===');

  const user = await prisma.user.findUnique({
    where: { uid: TEST_USER_ID },
  });

  const token = jwt.sign(
    { uid: user.uid, role: 'PASSENGER', merchantId: MERCHANT_ID, sid: user.activeSessionId },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  console.log('\n1. Mark account for deletion via DELETE /v1/passenger/account/delete');
  const delRes = await makeRequest({ path: '/v1/passenger/account/delete', method: 'DELETE', token });
  console.log('Delete API Status:', delRes.status, 'Response:', delRes.body);

  console.log('\n2. Attempt to access protected API (GET /v1/passenger/faqs) while account is deleted:');
  const lockedApiRes = await makeRequest({ path: '/v1/passenger/faqs', method: 'GET', token });
  console.log('Locked API Status:', lockedApiRes.status, 'Response:', lockedApiRes.body);

  console.log('\n3. Recover account via PUT /v1/passenger/account/recover');
  const recRes = await makeRequest({ path: '/v1/passenger/account/recover', method: 'PUT', token });
  console.log('Recover API Status:', recRes.status, 'Response:', recRes.body);

  console.log('\n4. Access protected API (GET /v1/passenger/faqs) after recovery:');
  const unlockedApiRes = await makeRequest({ path: '/v1/passenger/faqs', method: 'GET', token });
  console.log('Unlocked API Status:', unlockedApiRes.status, 'Success:', unlockedApiRes.body.status, 'Total FAQs:', unlockedApiRes.body.items?.pagination?.total);

  process.exit(0);
}

testHttpLockout().catch((e) => {
  console.error('HTTP Test failed:', e);
  process.exit(1);
});
