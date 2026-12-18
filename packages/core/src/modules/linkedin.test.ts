import { beforeEach, describe, expect, mock, test } from 'bun:test';

import { db } from '@oyster/db';
import { student1 } from '@oyster/db/test/constants';

import { syncLinkedInProfiles } from './linkedin';

// The scraper's response for the next sync. Each test sets it.
let apifyResponse: unknown[] = [];

mock.module('@/modules/apify', () => {
  return { runActor: mock(async () => apifyResponse) };
});

mock.module('@/infrastructure/redis', () => {
  return {
    cache: {
      get: mock(async () => null),
      set: mock(async () => {}),
    },
  };
});

mock.module('@/infrastructure/bull', () => {
  return { job: mock(() => {}) };
});

mock.module('@/infrastructure/mixpanel', () => {
  return { track: mock(() => {}) };
});

const linkedInUrl = 'https://www.linkedin.com/in/member-1';

// The scraper echoes the URL we asked for, including the member ID.
const originalQuery = { url: `${linkedInUrl}?id=${student1.id}` };

const validProfile = {
  education: [],
  experience: [],
  headline: null,
  location: { parsed: null },
  openToWork: false,
  originalQuery,
  photo: null,
};

async function sync() {
  return syncLinkedInProfiles({ memberIds: [student1.id!], useCache: false });
}

describe(syncLinkedInProfiles.name, () => {
  beforeEach(async () => {
    await db
      .updateTable('students')
      .set({ linkedInUrl })
      .where('id', '=', student1.id!)
      .execute();
  });

  test('Should report a valid profile with no changes as synced.', async () => {
    apifyResponse = [validProfile];

    const { syncedMemberIds } = await sync();

    expect(syncedMemberIds).toEqual([student1.id!]);
  });

  test('Should not report a member as synced when the scraper fails.', async () => {
    apifyResponse = [{ error: ['Profile unavailable'], originalQuery }];

    const { syncedMemberIds } = await sync();

    expect(syncedMemberIds).toEqual([]);
  });

  test('Should not report a member as synced when the profile fails validation.', async () => {
    apifyResponse = [{ ...validProfile, location: null }];

    const { syncedMemberIds } = await sync();

    expect(syncedMemberIds).toEqual([]);
  });

  test('Should not report a member as synced when the scraper returns nothing for them.', async () => {
    apifyResponse = [];

    const { syncedMemberIds } = await sync();

    expect(syncedMemberIds).toEqual([]);
  });

  test('Should still sync a profile with a school that has no LinkedIn page.', async () => {
    apifyResponse = [
      {
        ...validProfile,
        education: [
          {
            degree: "Bachelor's degree",
            fieldOfStudy: 'Computer Science',
            schoolLinkedinUrl: null,
            schoolName: 'A School Without a LinkedIn Page',
          },
        ],
      },
    ];

    const { syncedMemberIds } = await sync();

    expect(syncedMemberIds).toEqual([student1.id!]);
  });

  test('Should sync the valid profiles in a mixed batch.', async () => {
    const otherId = 'member-2';
    const otherUrl = 'https://www.linkedin.com/in/member-2';

    await db
      .insertInto('studentEmails')
      .values({ email: '2@gmail.com' })
      .execute();

    await db
      .insertInto('students')
      .values({
        ...student1,
        email: '2@gmail.com',
        id: otherId,
        linkedInUrl: otherUrl,
      })
      .execute();

    apifyResponse = [
      validProfile,
      {
        error: ['Profile unavailable'],
        originalQuery: { url: `${otherUrl}?id=${otherId}` },
      },
    ];

    const { syncedMemberIds } = await syncLinkedInProfiles({
      memberIds: [student1.id!, otherId],
      useCache: false,
    });

    expect(syncedMemberIds).toEqual([student1.id!]);
  });
});
