import { describe, expect, test } from 'bun:test';

import { db } from '@oyster/db';
import { company1, company4 } from '@oyster/db/test/constants';

import { createCompany } from './create-company';

async function countCompanies() {
  const { count } = await db
    .selectFrom('companies')
    .select((eb) => eb.fn.countAll<string>().as('count'))
    .executeTakeFirstOrThrow();

  return Number(count);
}

describe(createCompany.name, () => {
  test('Should create a company manually.', async () => {
    const before = await countCompanies();

    const result = await createCompany({
      domain: 'example.com',
      name: 'Example',
    });

    expect(result.ok).toBe(true);
    expect(await countCompanies()).toBe(before + 1);
  });

  test('Should not create a second company with the same domain.', async () => {
    await db.insertInto('companies').values(company4).execute();
    const before = await countCompanies();

    const result = await createCompany({
      domain: 'stripe.com',
      name: 'Stripe',
    });

    expect(result.ok).toBe(false);
    expect(!result.ok && result.code).toBe(409);
    expect(!result.ok && result.error).toContain('Stripe');
    expect(await countCompanies()).toBe(before);
  });

  test('Should match the domain ignoring case and a leading "www.".', async () => {
    await db.insertInto('companies').values(company4).execute();

    const result = await createCompany({
      domain: 'WWW.Stripe.com',
      name: 'Stripe, Inc.',
    });

    expect(result.ok).toBe(false);
    expect(!result.ok && result.code).toBe(409);
  });

  test('Should not create a company whose LinkedIn ID already exists.', async () => {
    const before = await countCompanies();

    // company1 (Adobe) has linkedinId "11" and no domain.
    const result = await createCompany({
      domain: 'adobe.com',
      linkedinSlug: company1.linkedinId!,
      name: 'Adobe',
    });

    expect(result.ok).toBe(false);
    expect(!result.ok && result.code).toBe(409);
    expect(await countCompanies()).toBe(before);
  });

  test('Should match the domain ignoring a scheme, "www." and a path.', async () => {
    await db.insertInto('companies').values(company4).execute();

    const result = await createCompany({
      domain: 'https://www.stripe.com/jobs',
      name: 'Stripe',
    });

    expect(result.ok).toBe(false);
    expect(!result.ok && result.code).toBe(409);

    // The failure carries the existing company's id so the UI can link to it.
    expect(!result.ok && result.context).toEqual({ id: company4.id! });
  });

  test('Should store the normalized domain for a new company.', async () => {
    const result = await createCompany({
      domain: 'https://www.Example.com/careers',
      name: 'Example',
    });

    expect(result.ok).toBe(true);

    const company = await db
      .selectFrom('companies')
      .select('domain')
      .where('id', '=', (result as { data: { id: string } }).data.id)
      .executeTakeFirstOrThrow();

    expect(company.domain).toBe('example.com');
  });

  test('Should create companies that only share a display name.', async () => {
    await db.insertInto('companies').values(company4).execute();

    const result = await createCompany({
      domain: 'stripe.dev',
      name: 'Stripe',
    });

    expect(result.ok).toBe(true);
  });
});
