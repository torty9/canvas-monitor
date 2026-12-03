// Easel (extension-only): Easel with no local server (see docs/extension-only-plan.md).
// A separate extension from Easel Sync in ../extension: it has no `key`, so Chrome gives
// it an id of its own, and nothing in this folder knows the address of the dashboard on
// localhost. The two can be installed side by side and do not see each other's data.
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
