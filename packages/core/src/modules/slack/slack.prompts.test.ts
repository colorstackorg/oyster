import { afterEach, describe, expect, setSystemTime, test } from 'bun:test';

import { buildMemberProfileUserPrompt } from './slack.prompts';

describe(buildMemberProfileUserPrompt.name, () => {
  afterEach(() => {
    setSystemTime();
  });

  test("Should include today's date at the time of the call.", () => {
    setSystemTime(new Date('2030-06-15T12:00:00'));

    const prompt = buildMemberProfileUserPrompt({
      question: 'What is Fam Friday?',
      formattedThreads: [],
    });

    expect(prompt).toContain("Today's date is 2030-06-15.");
  });

  test('Should not reuse a stale date across calls.', () => {
    setSystemTime(new Date('2030-06-15T12:00:00'));
    buildMemberProfileUserPrompt({ question: 'Q?', formattedThreads: [] });

    setSystemTime(new Date('2031-01-02T12:00:00'));

    const prompt = buildMemberProfileUserPrompt({
      question: 'Q?',
      formattedThreads: [],
    });

    expect(prompt).toContain("Today's date is 2031-01-02.");
    expect(prompt).not.toContain('2030-06-15');
  });

  test('Should include the question and threads.', () => {
    const prompt = buildMemberProfileUserPrompt({
      question: 'Has anyone applied to Google?',
      formattedThreads: ['thread A', 'thread B'],
    });

    expect(prompt).toContain(
      '<question>Has anyone applied to Google?</question>'
    );
    expect(prompt).toContain('<threads>thread A\n\nthread B</threads>');
  });
});
