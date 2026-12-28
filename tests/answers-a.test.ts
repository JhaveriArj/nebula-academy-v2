import { answers } from './helpers/checkAnswers';

// In three files, so they run at the same time.
answers((n) => n >= 1 && n <= 8);
