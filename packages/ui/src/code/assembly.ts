// Colours for AVR assembly as avr-gcc reads it: a remark begins with ; or //, and lines with # are for the C preprocessor.
// (The assembly mode that comes with CodeMirror is for other chips, where # begins a remark.)
import type { StreamParser } from '@codemirror/language';

interface State {
  /** Inside a remark that goes over several lines. */
  remark: boolean;
  /** Nothing but labels has been read on this line. */
  first: boolean;
}

export const assembly: StreamParser<State> = {
  name: 'avr-assembly',
  startState: () => ({ remark: false, first: true }),
  token(stream, state) {
    if (stream.sol()) state.first = true;
    if (state.remark || stream.match('/*')) {
      state.remark = !stream.match(/^.*?\*\//);
      if (state.remark) stream.skipToEnd();
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match(';') || stream.match('//')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (state.first && stream.match(/^#\s*\w+/)) return 'meta';
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/) || stream.match(/^<[\w/.]+>/)) return 'string';
    if (stream.match(/^'(?:[^'\\]|\\.)'?/)) return 'string';
    if (stream.match(/^[A-Za-z_.$][\w.$]*:/) || (state.first && stream.match(/^\d+:/))) return 'labelName';
    if (stream.match(/^\.[A-Za-z]\w*/)) {
      state.first = false;
      return 'meta';
    }
    if (stream.match(/^(?:0x[\da-f]+|0b[01]+|\d+)[ul]*\b/i)) return 'number';
    if (stream.match(/^(?:r(?:[12]?\d|3[01])|[xyz][hl]?)\b/i)) return 'typeName';
    if (stream.match(/^[A-Za-z_]\w*/)) {
      const instruction = state.first;
      state.first = false;
      return instruction ? 'keyword' : null;
    }
    stream.next();
    return null;
  },
  languageData: { commentTokens: { line: ';' } },
};
