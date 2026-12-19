import {
  type ActionFunctionArgs,
  data,
  Form,
  type LoaderFunctionArgs,
  redirect,
  useActionData,
} from 'react-router';

import { syncLinkedInProfiles } from '@oyster/core/linkedin';
import { Button, ErrorMessage, getErrors, Modal } from '@oyster/ui';

import { Route } from '@/shared/constants';
import {
  commitSession,
  ensureUserAuthenticated,
  toast,
  user,
} from '@/shared/session.server';

export async function loader({ request }: LoaderFunctionArgs) {
  await ensureUserAuthenticated(request);

  return null;
}

export async function action({ request }: ActionFunctionArgs) {
  const session = await ensureUserAuthenticated(request);

  const memberId = user(session);

  let syncedMemberIds: string[];

  try {
    syncedMemberIds = await syncLinkedInProfiles({
      memberIds: [memberId],
      useCache: false,
    });
  } catch {
    // The scrape can throw on a network failure or an unsuccessful API
    // response; return a generic retry message instead of a 500.
    return data(
      {
        error:
          'Something went wrong while syncing your LinkedIn profile. Please try again in a moment.',
      },
      { status: 502 }
    );
  }

  if (!syncedMemberIds.includes(memberId)) {
    return data(
      {
        error:
          "We couldn't sync your LinkedIn profile. Check that your LinkedIn URL is correct and your profile is public, then try again.",
      },
      { status: 502 }
    );
  }

  toast(session, {
    message: 'Synced LinkedIn profile.',
  });

  return redirect(Route['/profile/education'], {
    headers: {
      'Set-Cookie': await commitSession(session),
    },
  });
}

export default function SyncLinkedInModal() {
  const { error } = getErrors(useActionData<typeof action>());

  return (
    <Modal onCloseTo={Route['/profile/education']}>
      <Modal.Header>
        <Modal.Title>Sync LinkedIn Profile</Modal.Title>
        <Modal.CloseButton />
      </Modal.Header>

      <Modal.Description>
        This will sync your work history, education history, and current
        location with your LinkedIn profile. This should take less than 30
        seconds.
      </Modal.Description>

      <Form className="form" method="post">
        <ErrorMessage>{error}</ErrorMessage>

        <Button.Group>
          <Button.Submit>Sync</Button.Submit>
        </Button.Group>
      </Form>
    </Modal>
  );
}
