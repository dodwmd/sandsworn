export async function readHookInput(stream = process.stdin) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function editedTexts(toolInput) {
  const edits = Array.isArray(toolInput?.edits) ? toolInput.edits : [toolInput ?? {}];
  return edits.map((edit) => ({
    before: typeof edit.old_string === "string" ? edit.old_string : "",
    after: [edit.new_string, edit.content].find((text) => typeof text === "string") ?? "",
  }));
}
