/** A call before `init()` resolved. */
export class NotInitialized extends Error {
  constructor() {
    super('@fastyoke/lang: call `await init()` before using the language');
    this.name = 'NotInitialized';
  }
}

/** A failure the language reports as an error string rather than a report. */
export class LangError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LangError';
  }
}
