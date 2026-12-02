// One class's syllabus as Easel logged it: syllabus.html?id=<course id>. The text is built
// from the record in this browser's storage and is put on the page as text, never as markup.
(async () => {
  const out = document.getElementById('text');
  const id = new URLSearchParams(location.search).get('id') || '';
  try {
    const res = await easelFetch(`/syllabus/${/^\d{1,20}$/.test(id) ? id : 0}`);
    const body = await res.json();
    out.textContent = res.ok ? body.text : body.error;
  } catch (err) {
    out.textContent = `Could not open the syllabus: ${(err && err.message) || 'no reason given.'}`;
  }
})();
