// Easel: one Chrome extension, with no server (see docs/extension-only-plan.md for how it
// came about). The manifest has no `key`, so a copy loaded from this folder gets an id of
// its own and does not see the data of the Easel installed from the store.
//
// This file only says what the background script is made of. It is a module because
// pdf.js is one, and a background script cannot load anything once it is running: the PDF
// reader is imported here, up front, and handed to file-text.js. The other files are plain
// scripts that also load in a page and in the Node tests; imported here, each runs once
// and hands out its functions. What the background script does is in worker.js.
import './lib/classify.js';
import './lib/raw.js';
import './lib/hash.js';
import './lib/grades.js';
import './lib/zip.js';
import './lib/unzip.js';
import './lib/pptx-text.js';
import './lib/docx-text.js';
import './lib/assignment-prompt.js';
import './lib/syllabus-text.js';
import './lib/summaries.js';
import './lib/canvas.js';
import './lib/storage.js';
import './lib/your-data.js';
import './lib/state.js';
import './lib/file-text.js';
import './lib/syllabus-store.js';
import './lib/material-rules.js';
import './lib/materials-store.js';
import './lib/connections.js';
import './lib/chat-context.js';
import './lib/api.js';
import './lib/chatgpt.js';
import './lib/chatgpt-chat.js';
import './assignment.js';
import './materials.js';
import { pdfText } from './lib/pdf-text.mjs';
import './worker.js';

globalThis.pdfText = pdfText;
