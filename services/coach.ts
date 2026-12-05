// services/coach.ts
// The explorer coach's spoken lines. Warm, specific and on the child's side:
// praise effort and strategy, treat mistakes as part of learning, never mock.
//
// Every line here is fixed text, so the server can voice and cache each one once
// (see /api/tts). Keep lines short — they play between questions.

export type CoachMoment = 'correct' | 'wrong' | 'complete' | 'streak' | 'welcome';

const LINES: Record<CoachMoment, string[]> = {
  correct: [
    'Yes! You got it.',
    'Brilliant thinking!',
    'Spot on, explorer!',
    "That's right! Your brain is on fire today.",
    'Nailed it!',
    'Great work. Onward!',
    'Correct! You are really getting the hang of this.',
    'Superb! Another step up the trail.',
  ],
  wrong: [
    "Not quite. Let's try again.",
    'Close! Have another look.',
    'Mistakes help us learn. Try once more.',
    "That one's tricky. You can do it.",
    "Hmm, not that one. Take your time.",
    'Good try! Think it through again.',
  ],
  complete: [
    'Mission complete! You should be proud of that.',
    'You did it! Ready for the next adventure?',
    'Level cleared. Great explorers keep going!',
    'Brilliant job! Your map just got bigger.',
  ],
  streak: [
    "You're on a roll!",
    'Streak! Keep it going!',
    'Unstoppable!',
  ],
  welcome: [
    'Welcome back, explorer! Your quests are waiting.',
    "Hello again! Let's see what we discover today.",
  ],
};

let lastIndex: Partial<Record<CoachMoment, number>> = {};

/** A random line for the moment, never the same line twice in a row. */
export function coachLine(moment: CoachMoment): string {
  const options = LINES[moment];
  let index = Math.floor(Math.random() * options.length);
  if (options.length > 1 && index === lastIndex[moment]) index = (index + 1) % options.length;
  lastIndex[moment] = index;
  return options[index];
}

/** All fixed coach lines, for pre-generating voice clips. */
export const ALL_COACH_LINES = Object.values(LINES).flat();
