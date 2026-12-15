import prisma from '../src/api/v1/config/db.js';
import {
  requestAccountDeletionHelper,
  recoverAccountHelper,
} from '../src/api/v1/helper/user/userProfile/profile.helper.js';

const TEST_USER_ID = 'a791c52a-fc4b-4c01-8e8f-f1ee2042d654';

async function runTests() {
  console.log('=== 1. ENSURE USER IS CURRENTLY ACTIVE ===');
  await prisma.user.update({
    where: { uid: TEST_USER_ID },
    data: { isDeleted: false, deletedAt: null },
  });
  await prisma.passengerProfile.update({
    where: { passengerId: TEST_USER_ID },
    data: { status: 'ACTIVE' },
  });
  console.log('User reset to active state.');

  console.log('\n=== 2. TEST SELF ACCOUNT DELETION ===');
  const delRes = await requestAccountDeletionHelper({ uid: TEST_USER_ID, userRole: 'PASSENGER' });
  console.log('Deletion Result:', JSON.stringify(delRes, null, 2));

  console.log('\n=== 3. TEST RE-DELETION WHEN ALREADY DELETED ===');
  const delAgainRes = await requestAccountDeletionHelper({ uid: TEST_USER_ID, userRole: 'PASSENGER' });
  console.log('Duplicate Deletion Result:', JSON.stringify(delAgainRes, null, 2));

  console.log('\n=== 4. TEST 30-DAY EXPIRATION BLOCK (> 30 DAYS) ===');
  const pastDate = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000);
  await prisma.user.update({
    where: { uid: TEST_USER_ID },
    data: { deletedAt: pastDate },
  });
  const expiredRecoverRes = await recoverAccountHelper({ uid: TEST_USER_ID, userRole: 'PASSENGER' });
  console.log('Expired Recovery Result:', JSON.stringify(expiredRecoverRes, null, 2));

  console.log('\n=== 5. TEST VALID RECOVERY WITHIN 30 DAYS ===');
  const recentDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000); // 2 days ago
  await prisma.user.update({
    where: { uid: TEST_USER_ID },
    data: { deletedAt: recentDate },
  });
  const validRecoverRes = await recoverAccountHelper({ uid: TEST_USER_ID, userRole: 'PASSENGER' });
  console.log('Valid Recovery Result:', JSON.stringify(validRecoverRes, null, 2));

  console.log('\n=== 6. TEST RECOVERING AN ALREADY ACTIVE ACCOUNT ===');
  const alreadyActiveRes = await recoverAccountHelper({ uid: TEST_USER_ID, userRole: 'PASSENGER' });
  console.log('Already Active Recovery Result:', JSON.stringify(alreadyActiveRes, null, 2));

  console.log('\n=== ALL LIFECYCLE HELPER TESTS COMPLETED SUCCESSFULLY ===');
  process.exit(0);
}

runTests().catch((e) => {
  console.error('Test failed:', e);
  process.exit(1);
});
