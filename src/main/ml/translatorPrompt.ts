const DEVELOPER = 'A software developer is dictating instructions to a coding assistant.';

// "Son" on its own is a surname to the model; "en son" can only mean the latest one.
const LATEST =
  /(?<!\p{L}|en )son (?=(?:commit|branch|pull request|PR|deploy|release|migration|build)(?!\p{L}))/giu;

/**
 * The request in the format Hy-MT3 was trained on, with its own chat markers. The part before the
 * text never changes, so the model keeps it in memory between sentences.
 */
export function translatorPrompt(text: string, developer: boolean, names: string[] = []): string {
  const glossary = names.length
    ? 'Reference the following translations:\n' +
      names.map((name) => `${name} translates to ${name}`).join('\n') +
      '\n\n'
    : '';
  const task = developer
    ? `[Background Information]\n${DEVELOPER}\n\n${glossary}Please translate the following text into English, taking the provided background information into consideration. Output only the translation.\n\n[Source Text]\n`
    : `${glossary}Translate the following text into English. Note that you must ONLY output the translated result without any additional explanation:\n\n`;
  return (
    '<｜hy_begin▁of▁sentence｜><｜hy_User｜>' +
    task +
    // The markers belong to the prompt. Dictated text must not be able to close it.
    text.replace(/<｜[^｜]*｜>/gu, ' ').replace(LATEST, 'en son ') +
    '<｜hy_Assistant｜>'
  );
}
