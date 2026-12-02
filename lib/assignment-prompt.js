// The assignment prompt lives in extension/lib/assignment-prompt.js, where an extension page
// can build it too. There an attachment is plain bytes; the server and its tests work with
// a Buffer.
const core = require('../extension/lib/assignment-prompt');

function buildAssignmentPrompt(input, options) {
  const out = core.buildAssignmentPrompt(input, options);
  for (const [name, content] of out.files) {
    if (typeof content !== 'string') out.files.set(name, Buffer.from(content.buffer, content.byteOffset, content.byteLength));
  }
  return out;
}

module.exports = { buildAssignmentPrompt, validatePacket: core.validatePacket };
