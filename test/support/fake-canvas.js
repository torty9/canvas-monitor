// A stand-in for Canvas, for the readers in extension-only/lib/canvas.js: globalThis.fetch is
// swapped for one that answers from a list of routes, and nothing leaves this computer.
//
//   const canvas = fakeCanvas([[/^\/api\/v1\/courses\?/, () => ({ body: [course(1, 'BIO 101')] })], ...]);
//   ...
//   canvas.restore();
//
// A route is [pattern on the path and query, (url, options) -> answer]. An answer is
//   { status, body, headers }   body: JSON for anything but a string, which is sent as it is
//   { hang: true }              never answers, until the request's own time limit stops it
//   a Response                  as it is
// What is not routed is a 404. `calls` lists every address asked, `open` how many are unanswered
// right now, and `peak` the most there were at once.
const BASE = 'https://school.instructure.com';

function fakeCanvas(routes) {
  const real = globalThis.fetch;
  const canvas = { calls: [], open: 0, peak: 0, restore: () => { globalThis.fetch = real; } };
  globalThis.fetch = async (url, options = {}) => {
    canvas.calls.push(url);
    if (options.method && options.method !== 'GET') throw new Error('Canvas is only ever read with GET');
    const u = new URL(url);
    const route = routes.find(([pattern]) => pattern.test(u.origin === BASE ? u.pathname + u.search : url));
    const answer = route ? route[1](u, options) : { status: 404, body: { errors: [{ message: 'The specified resource does not exist.' }] } };
    canvas.open++;
    canvas.peak = Math.max(canvas.peak, canvas.open);
    try {
      // A moment's delay, so requests that are asked together are open together.
      await new Promise((resolve) => setTimeout(resolve, 2));
      if (answer instanceof Response) return answer;
      if (answer.hang) {
        return await new Promise((resolve, reject) => {
          const { signal } = options;
          if (!signal) return;
          // The timer of a request's time limit does not keep Node running (AbortSignal.timeout), and
          // Node 22's test runner does not either: with nothing else open the test would be cancelled
          // before the limit is reached. This one keeps it running until the limit ends the request, and
          // for a minute at most.
          const awake = setTimeout(reject, 60000, new Error('No time limit ended this request.'));
          const end = () => { clearTimeout(awake); reject(signal.reason); };
          // On a busy machine a short limit may have run out by now. That is not told again, so it is looked at first.
          if (signal.aborted) end();
          else signal.addEventListener('abort', end, { once: true });
        });
      }
      const text = typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body === undefined ? [] : answer.body);
      const headers = { 'Content-Type': typeof answer.body === 'string' ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8', ...(answer.headers || {}) };
      return new Response(text, { status: answer.status || 200, headers });
    } finally {
      canvas.open--;
    }
  };
  return canvas;
}

// A class as the class list gives it, with the student's enrollment.
const course = (id, code) => ({ id, name: `${code} name`, course_code: code, term: { name: 'Fall 2026' }, enrollments: [{ type: 'student', computed_current_score: 90 }] });

module.exports = { BASE, fakeCanvas, course };
