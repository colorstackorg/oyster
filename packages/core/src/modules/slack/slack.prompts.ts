import dayjs from 'dayjs';
import dedent from 'dedent';

type BuildMemberProfileUserPromptInput = {
  question: string;
  formattedThreads: string[];
};

/**
 * Builds the per-request user prompt for the member profile "Ask AI" feature.
 *
 * Today's date lives here (and not in the system prompt) so that it's computed
 * on every request. A module-level template would only be evaluated once, when
 * the module is loaded, which makes the date go stale on long-running servers.
 * This also keeps the cached system prompt identical across requests.
 */
export function buildMemberProfileUserPrompt({
  question,
  formattedThreads,
}: BuildMemberProfileUserPromptInput): string {
  return dedent`
    Today's date is ${dayjs().format('YYYY-MM-DD')}.

    Please answer the following question based on the Slack context provided:

    <question>${question}</question>
    <threads>${formattedThreads.join('\n\n')}</threads>
  `;
}
