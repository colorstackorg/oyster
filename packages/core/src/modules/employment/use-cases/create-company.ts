import { sql } from 'kysely';

import { db } from '@oyster/db';
import { id } from '@oyster/utils';

import { isApifyConfigured } from '@/modules/apify';
import { type AdminCreateCompanyInput } from '@/modules/employment/employment.types';
import {
  fetchCompanyFromLinkedIn,
  getDomainFromCompanyWebsite,
} from '@/modules/employment/use-cases/fetch-company-from-linkedin';
import { fail, type Result, success } from '@/shared/utils/core';

export async function createCompany({
  domain,
  imageUrl,
  linkedinSlug,
  name,
}: Omit<AdminCreateCompanyInput, 'resumeBookIds'>): Promise<
  Result<{ id: string }, { id: string }>
> {
  if (linkedinSlug && isApifyConfigured()) {
    try {
      return await createCompanyFromLinkedIn(linkedinSlug);
    } catch {
      if (!name || !domain) {
        return fail<{ id: string }, { id: string }>({
          code: 502,
          error:
            'Failed to fetch company from LinkedIn. Enter a name and domain manually, or try again later.',
        });
      }
    }
  }

  if (linkedinSlug && !isApifyConfigured() && (!name || !domain)) {
    return fail<{ id: string }, { id: string }>({
      code: 400,
      error:
        'Apify is not configured. Enter a company name and domain manually, or set APIFY_API_TOKEN.',
    });
  }

  if (!name || !domain) {
    return fail<{ id: string }, { id: string }>({
      code: 400,
      error: 'Company name and domain are required.',
    });
  }

  const existingCompany = await findExistingCompany({ domain, linkedinSlug });

  if (existingCompany) {
    return fail<{ id: string }, { id: string }>({
      code: 409,
      context: { id: existingCompany.id },
      error: `${existingCompany.name} already exists in the database.`,
    });
  }

  const companyId = id();

  await db
    .insertInto('companies')
    .values({
      domain: normalizeDomain(domain),
      id: companyId,
      ...(imageUrl && { imageUrl }),
      ...(linkedinSlug && { linkedinSlug }),
      name,
    })
    .execute();

  return success<{ id: string }, { id: string }>({ id: companyId });
}

type FindExistingCompanyInput = {
  domain: string;
  linkedinSlug?: string;
};

/**
 * Finds a company that a manual entry would duplicate: one with the same
 * domain (ignoring case and a leading "www."), or the same LinkedIn slug or ID
 * when one was given. Companies that only share a display name are distinct,
 * so the name isn't used.
 */
async function findExistingCompany({
  domain,
  linkedinSlug,
}: FindExistingCompanyInput) {
  const normalizedDomain = normalizeDomain(domain);

  return db
    .selectFrom('companies')
    .select(['id', 'name'])
    .where((eb) => {
      return eb.or([
        eb(
          sql`regexp_replace(regexp_replace(lower(domain), '^(https?://)?(www\\.)?', ''), '/.*$', '')`,
          '=',
          normalizedDomain
        ),
        ...(linkedinSlug
          ? [
              eb('linkedinSlug', '=', linkedinSlug),
              eb('linkedinId', '=', linkedinSlug),
            ]
          : []),
      ]);
    })
    .executeTakeFirst();
}

function normalizeDomain(domain: string) {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '') // Strip the scheme (http:// or https://).
    .replace(/^www\./, '') // Strip a leading "www.".
    .replace(/\/.*$/, ''); // Strip a trailing slash and any path.
}

async function createCompanyFromLinkedIn(
  linkedinSlug: string
): Promise<Result<{ id: string }, { id: string }>> {
  const existingCompany = await db
    .selectFrom('companies')
    .select(['id', 'name'])
    .where((eb) => {
      return eb.or([
        eb('linkedinSlug', '=', linkedinSlug),
        eb('linkedinId', '=', linkedinSlug),
      ]);
    })
    .executeTakeFirst();

  if (existingCompany) {
    return fail<{ id: string }, { id: string }>({
      code: 409,
      context: { id: existingCompany.id },
      error: `${existingCompany.name} already exists in the database.`,
    });
  }

  const companyFromLinkedIn = await fetchCompanyFromLinkedIn(linkedinSlug);

  if (!companyFromLinkedIn) {
    return fail<{ id: string }, { id: string }>({
      code: 404,
      error: 'Company not found on LinkedIn.',
    });
  }

  const companyId = id();

  await db
    .insertInto('companies')
    .values({
      description: companyFromLinkedIn.description,
      domain: companyFromLinkedIn.website
        ? getDomainFromCompanyWebsite(companyFromLinkedIn.website)
        : undefined,
      id: companyId,
      imageUrl: companyFromLinkedIn.logo,
      linkedinId: companyFromLinkedIn.id,
      linkedinSlug: companyFromLinkedIn.universalName,
      name: companyFromLinkedIn.name,
    })
    .execute();

  return success<{ id: string }, { id: string }>({ id: companyId });
}
