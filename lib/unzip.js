// The ZIP reader and the PowerPoint reader live in extension/lib, where the extension reads
// Word files with the same unzip. Reading is asynchronous there: pptxText() resolves the text.
const { unzip } = require('../extension/lib/unzip');
const { pptxText } = require('../extension/lib/pptx-text');

module.exports = { unzip, pptxText };
