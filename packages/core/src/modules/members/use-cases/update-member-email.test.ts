import { beforeEach, describe, expect, mock, test } from 'bun:test';

import { db } from '@oyster/db';
import { student1 } from '@oyster/db/test/constants';

import { updateMemberEmail } from './update-member-email';

// Don't enqueue real jobs (no Redis in tests).
mock.module('@/infrastructure/bull', () => {
  return { job: mock(() => {}) };
});

async function getEmails() {
  const rows = await db
    .selectFrom('studentEmails')
    .select('email')
    .where('studentId', '=', student1.id!)
    .execute();

  // Sort in JS rather than SQL: Postgres ORDER BY is collation-dependent (CI
  // and local collations order punctuation like "%" and "." differently), so
  // sort deterministically here since the tests only check which emails exist.
  return rows.map((row) => row.email).sort();
}

async function getPrimaryEmail() {
  const row = await db
    .selectFrom('students')
    .select('email')
    .where('id', '=', student1.id!)
    .executeTakeFirstOrThrow();

  return row.email;
}

describe(updateMemberEmail.name, () => {
  beforeEach(async () => {
    // Start from a member whose primary has an underscore and whose secondary
    // differs from it only where "_" would match as a wildcard.
    await db
      .insertInto('studentEmails')
      .values([
        { email: 'john_doe@example.com', studentId: student1.id },
        { email: 'john.doe@example.com', studentId: student1.id },
      ])
      .execute();

    await db
      .updateTable('students')
      .set({ email: 'john_doe@example.com' })
      .where('id', '=', student1.id!)
      .execute();

    await db
      .deleteFrom('studentEmails')
      .where('email', '=', student1.email)
      .execute();
  });

  test('Should treat "_" literally when promoting a secondary email.', async () => {
    const result = await updateMemberEmail({
      email: 'john.doe@example.com',
      id: student1.id!,
    });

    expect(result).toBeUndefined();
    expect(await getPrimaryEmail()).toBe('john.doe@example.com');

    // Only the previous primary is deleted, not the promoted address.
    expect(await getEmails()).toEqual([
      '1@outlook.com',
      'john.doe@example.com',
    ]);
  });

  test('Should not match a different email through a "%" wildcard.', async () => {
    const result = await updateMemberEmail({
      email: 'john%@example.com',
      id: student1.id!,
    });

    expect(result).toBeUndefined();
    expect(await getPrimaryEmail()).toBe('john%@example.com');
    expect(await getEmails()).toEqual([
      '1@outlook.com',
      'john%@example.com',
      'john.doe@example.com',
    ]);
  });

  test('Should match an existing email case-insensitively and keep its stored spelling.', async () => {
    const result = await updateMemberEmail({
      email: 'JOHN.DOE@EXAMPLE.COM',
      id: student1.id!,
    });

    expect(result).toBeUndefined();
    expect(await getPrimaryEmail()).toBe('john.doe@example.com');
    expect(await getEmails()).toEqual([
      '1@outlook.com',
      'john.doe@example.com',
    ]);
  });

  test('Should reject an email that belongs to another member.', async () => {
    await db
      .insertInto('studentEmails')
      .values({ email: 'taken@example.com' })
      .execute();

    await db
      .insertInto('students')
      .values({ ...student1, email: 'taken@example.com', id: 'other-member' })
      .execute();

    await db
      .updateTable('studentEmails')
      .set({ studentId: 'other-member' })
      .where('email', '=', 'taken@example.com')
      .execute();

    const result = await updateMemberEmail({
      email: 'Taken@Example.com',
      id: student1.id!,
    });

    expect(result).toBeInstanceOf(Error);
    expect(await getPrimaryEmail()).toBe('john_doe@example.com');
  });
});
