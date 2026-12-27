// The choice of a language for a new program. What cannot be used for the chosen board says why.
import type { BoardId } from '@anu/contract';
import { LANGUAGES, whyNot, type Language, type LanguageId } from '@anu/document';
import { openDialog } from '../app/dialogs.ts';
import { attr, h } from '../core/dom.ts';

export interface NewProgramNeeds {
  readonly board: { readonly id: BoardId; readonly name: string };
  /** The language of the code now. */
  readonly now: LanguageId;
  /** How many code files the new program would take the place of. */
  readonly files: number;
}

/** Null when the user presses Esc or Cancel. */
export function askLanguage({ board, now, files }: NewProgramNeeds): Promise<LanguageId | null> {
  return new Promise((resolve) => {
    let answer: LanguageId | null = null;
    const row = (language: Language): HTMLElement => {
      const why = whyNot(language.id, board.id);
      const words = `language-${language.id}`;
      return h(
        'label',
        { class: 'language', 'data-language': language.id, 'data-off': why === undefined ? null : true },
        h('input', { type: 'radio', name: 'language', value: language.id, disabled: why !== undefined, 'aria-describedby': words }),
        h('span', { class: 'language-words' }, h('strong', {}, language.name), h('span', { id: words, class: 'soft' }, why ?? language.about)),
        h('code', { class: 'soft' }, language.main),
      );
    };
    const form = h(
      'form',
      {
        id: 'new-program',
        onsubmit: (e: Event) => {
          e.preventDefault();
          const picked = form.querySelector<HTMLInputElement>('input:checked')?.value;
          answer = LANGUAGES.find((language) => language.id === picked)?.id ?? null;
          dialog.close();
        },
      },
      h('fieldset', { class: 'languages' }, h('legend', {}, `Languages for ${board.name}`), ...LANGUAGES.map(row)),
    );
    const first = form.querySelector<HTMLInputElement>(`input[value=${now}]:not(:disabled)`) ?? form.querySelector<HTMLInputElement>('input:not(:disabled)');
    attr(first!, 'checked', true);
    attr(first!, 'autofocus', true);
    const dialog = openDialog(
      'New program',
      [
        h('p', {}, 'Every program starts with a light that blinks, and works as it is. Change it from there.'),
        form,
        files > 0 && h('p', { class: 'note', role: 'note' }, `It takes the place of the ${files === 1 ? 'code file' : `${files} code files`} you have now. Undo brings ${files === 1 ? 'it' : 'them'} back.`),
      ],
      [h('button', { type: 'button', class: 'button', onclick: () => dialog.close() }, 'Cancel'), h('button', { type: 'submit', class: 'button main', form: 'new-program' }, 'Make it')],
      true,
    );
    dialog.addEventListener('close', () => resolve(answer));
  });
}
