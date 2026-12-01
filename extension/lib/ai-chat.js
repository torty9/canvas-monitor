// The chat with the student's own API key. Today the Claude CLI reads a folder of files
// that Easel exports (lib/chat-context.js) with its Read, Grep and Glob tools. Here the
// same files stay in memory and the model is given two tools of Easel's own that can only
// look into them: read one file, or search them all. There is nothing else it can call,
// so it can change nothing and reach nothing outside the export.
//
// Proof of concept (see docs/extension-only-plan.md); loaded together with anthropic.js.

// The client next to this file: required in Node, already in scope in the extension.
const aiClient = typeof module !== 'undefined' ? require('./anthropic') : { anthropicCall, AI_MODELS, AiError, usageOf, addUsage };

const CHAT_MAX_ROUNDS = 8; // requests per question, so a loop cannot run up a bill
const CHAT_FILE_LIMIT = 60000; // characters of one file handed back
const CHAT_SEARCH_LIMIT = 40; // lines one search hands back

const CHAT_TOOLS = [
  {
    name: 'read_file',
    description: 'Read one file of the export of the student\'s Canvas data, by the path shown in the overview, for example courses/BIO-101.md or syllabus/BIO-101.txt.',
    strict: true,
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Path of the file inside the export.' } }, required: ['path'], additionalProperties: false },
  },
  {
    name: 'search',
    description: 'Search every file of the export for a word or phrase, ignoring case. Returns the matching lines with the file each is in.',
    strict: true,
    input_schema: { type: 'object', properties: { text: { type: 'string', description: 'The word or phrase to look for, as plain text.' } }, required: ['text'], additionalProperties: false },
  },
];

// What to show while it is looking something up.
function chatToolLabel(name, input) {
  const path = String((input && input.path) || '');
  const cls = path.replace(/^.*\//, '').replace(/\.[a-z]+$/, '').replace(/-/g, ' ');
  if (name === 'read_file') {
    if (path.startsWith('syllabus/')) return `Reading the ${cls} syllabus`;
    if (path.startsWith('courses/')) return `Reading ${cls} assignments and announcements`;
    if (path === 'overview.md') return 'Checking what is due';
    return 'Reading your Canvas data';
  }
  const what = String((input && input.text) || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return what ? `Searching your Canvas data for “${what}”` : 'Searching your Canvas data';
}

// Runs one tool call against the files (a Map of path -> text). Never throws: a call that
// cannot be answered is answered with an error the model can read and correct.
function runChatTool(files, name, input) {
  const tool = String(name || '').toLowerCase();
  if (tool === 'read_file') {
    const path = String((input && input.path) || '').replace(/^\.?\/+/, '');
    if (!files.has(path)) {
      const near = [...files.keys()].filter((p) => p.toLowerCase().includes(path.toLowerCase().replace(/^.*\//, '').replace(/\.[a-z]+$/, ''))).slice(0, 8);
      return { is_error: true, content: `There is no file "${path}".${near.length ? ` Did you mean: ${near.join(', ')}?` : ' The overview lists the files.'}` };
    }
    const text = files.get(path);
    return { content: text.length > CHAT_FILE_LIMIT ? `${text.slice(0, CHAT_FILE_LIMIT)}\n[Cut here: the file is longer. Search it for what you need.]` : text };
  }
  if (tool === 'search') {
    const needle = String((input && input.text) || '').toLowerCase().trim();
    if (needle.length < 2) return { is_error: true, content: 'Give a word or phrase of at least two characters.' };
    const hits = [];
    let more = 0;
    for (const [path, text] of files) {
      text.split('\n').forEach((line, n) => {
        if (!line.toLowerCase().includes(needle)) return;
        if (hits.length < CHAT_SEARCH_LIMIT) hits.push(`${path}:${n + 1}: ${line.trim().slice(0, 300)}`);
        else more++;
      });
    }
    if (!hits.length) return { content: `No line in any file contains "${needle}".` };
    return { content: hits.join('\n') + (more ? `\n[${more} more matching lines not shown. Search for something narrower.]` : '') };
  }
  return { is_error: true, content: `There is no tool "${name}". The tools are read_file and search.` };
}

// Answers one question. request: { key, system, messages, files }.
//   messages: the conversation so far, ending with the student's new message. It is only
//   ever added to: what the model wrote goes back exactly as it came, its thinking
//   included, which is what lets it be sent again and read from the cache.
// Events go to emit(): { type: 'tool', text } and { type: 'text', text }.
// Resolves { messages, text, usage, rounds }; rejects with an AiError.
async function chatTurn(request, emit = () => {}, deps = {}) {
  const messages = [...request.messages];
  let usage = null;
  for (let round = 1; round <= CHAT_MAX_ROUNDS; round++) {
    const started = Date.now();
    const message = await aiClient.anthropicCall(request.key, '/v1/messages', {
      model: aiClient.AI_MODELS.chat,
      max_tokens: 16000,
      // The beginning of every request is the same as the last one's, so most of it is
      // read from Anthropic's cache at a twentieth of the price.
      cache_control: { type: 'ephemeral' },
      system: String(request.system || ''),
      tools: CHAT_TOOLS,
      output_config: { effort: 'low' },
      fallbacks: [{ model: 'claude-sonnet-5' }],
      messages,
    }, deps);
    usage = aiClient.addUsage(usage, aiClient.usageOf(message, Date.now() - started));
    const fail = (code, detail) => Object.assign(new aiClient.AiError(code, detail), { usage, messages });
    if (message.stop_reason === 'refusal') throw fail('refused', message.stop_details && message.stop_details.category);
    if (message.stop_reason === 'max_tokens') throw fail('cut_off');
    const content = Array.isArray(message.content) ? message.content : [];
    messages.push({ role: 'assistant', content });
    const calls = content.filter((b) => b && b.type === 'tool_use');
    if (message.stop_reason !== 'tool_use' || !calls.length) {
      // Anything it said before a lookup was "let me check"; only the last message is the answer.
      const text = content.filter((b) => b && b.type === 'text').map((b) => b.text).join('');
      emit({ type: 'text', text });
      return { messages, text, usage, rounds: round };
    }
    // Every call of this turn is answered in one message, in the order it was asked.
    messages.push({ role: 'user', content: calls.map((call) => {
      emit({ type: 'tool', text: chatToolLabel(call.name, call.input) });
      return { type: 'tool_result', tool_use_id: call.id, ...runChatTool(request.files, call.name, call.input) };
    }) });
  }
  throw Object.assign(new aiClient.AiError('failed', 'too many lookups for one question'), { usage, messages });
}

if (typeof module !== 'undefined') {
  module.exports = { CHAT_TOOLS, CHAT_MAX_ROUNDS, chatTurn, runChatTool, chatToolLabel };
}
