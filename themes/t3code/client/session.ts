interface Target {
  requested: string;
  revision: number;
  focused: string | null;
  agentId: string;
}

// Explorer clicks leave main-pane focus unchanged. A deliberate open wins
// until the user actually switches to another main conversation.
export function reviewTarget(
  previous: Target | null,
  requested: string,
  revision: number,
  focused: string | null,
): Target {
  if (!previous || previous.revision !== revision || previous.requested !== requested)
    return { requested, revision, focused, agentId: requested };
  if (focused === previous.focused) return previous;
  return { ...previous, focused, agentId: focused ?? previous.agentId };
}

export interface Insertion {
  offset: number;
  text: string;
}

export function appendQuote(prompt: string, quote: string): Insertion {
  const separator = prompt && !prompt.endsWith("\n") ? "\n" : "";
  return { offset: prompt.length, text: separator + quote + "\n" };
}

// Remove exactly our addition. Keep text typed after it and never roll the
// whole draft back to an earlier snapshot.
export function undoQuote(prompt: string, insertion: Insertion) {
  const { offset, text } = insertion;
  return prompt.startsWith(text, offset)
    ? prompt.slice(0, offset) + prompt.slice(offset + text.length)
    : null;
}
