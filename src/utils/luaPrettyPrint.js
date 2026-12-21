// Display-only Lua pretty-printer for Review & Export preview.
// Never mutates wire payloads, Base64 encodings, or compiler-validated slot Lua.
export function formatLuaForPreview(source) {
  const text = String(source || '').replace(/\r\n?/g, '\n').trim();
  if (!text) return '';

  const lines = [];
  let indent = 0;
  let current = '';
  let i = 0;

  const flush = () => {
    const trimmed = current.trim();
    if (trimmed) lines.push(`${'  '.repeat(Math.max(0, indent))}${trimmed}`);
    current = '';
  };

  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];

    // Preserve single-line comments verbatim.
    if (ch === '-' && next === '-') {
      flush();
      const end = text.indexOf('\n', i);
      const comment = end === -1 ? text.slice(i) : text.slice(i, end);
      lines.push(`${'  '.repeat(Math.max(0, indent))}${comment.trimEnd()}`);
      i = end === -1 ? text.length : end + 1;
      continue;
    }

    // Preserve long bracket strings [[...]].
    if (ch === '[' && next === '[') {
      const end = text.indexOf(']]', i + 2);
      if (end !== -1) {
        current += text.slice(i, end + 2);
        i = end + 2;
        continue;
      }
    }

    // Preserve quoted strings verbatim (including escapes).
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < text.length) {
        if (text[j] === '\\') {
          j += 2;
          continue;
        }
        if (text[j] === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      current += text.slice(i, j);
      i = j;
      continue;
    }

    if (ch === '\n') {
      flush();
      i += 1;
      continue;
    }

    if (ch === '{') {
      // Keep tiny empty tables like `{}` on one line.
      let k = i + 1;
      while (k < text.length && /\s/.test(text[k])) k += 1;
      if (text[k] === '}') {
        current += '{}';
        i = k + 1;
        continue;
      }
      current += '{';
      flush();
      indent += 1;
      i += 1;
      continue;
    }

    if (ch === '}') {
      flush();
      indent = Math.max(0, indent - 1);
      current += '}';
      if (text[i + 1] === ',') {
        current += ',';
        i += 2;
      } else {
        i += 1;
      }
      flush();
      continue;
    }

    if (ch === ',') {
      current += ',';
      flush();
      i += 1;
      continue;
    }

    if (ch === ';') {
      current += ';';
      flush();
      i += 1;
      continue;
    }

    if (ch === '=' && text[i - 1] !== '=' && text[i - 1] !== '~' && text[i - 1] !== '<' && text[i - 1] !== '>' && next !== '=') {
      current = `${current.trimEnd()} = `;
      i += 1;
      while (i < text.length && text[i] === ' ') i += 1;
      continue;
    }

    current += ch;
    i += 1;
  }

  flush();
  return lines.join('\n');
}
