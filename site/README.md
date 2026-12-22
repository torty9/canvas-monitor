# Easel's website

A single static page: `index.html`, `style.css`, and `img/`. The page's one script is inside
`index.html`. No build step, no framework, no fonts or scripts from anywhere else. Links to the
page's own files are relative, so it works from any folder of any web server. Three addresses in
the head of `index.html` are absolute and name `torty9.github.io/canvas-monitor`: the canonical
link, `og:url`, and `og:image`. Change them when the site moves.

It reuses Easel's own design tokens (`docs/liquid-glass/foundation.css`) and follows the voice
in `docs/voice/`. The eighteen WebP pictures in `img/`, and `social.jpg`, which is shown beside a link
to the site, come from `node site/pictures.js`. It takes
them from Easel itself against the same made-up classes as the store pictures (both run
`store/browser.js`), at twice the size and in light and dark, and cuts the close-ups, with narrower cuts for phones.
Each one shows the light or dark version to match the reader's setting. The Ask Easel picture is
always dark because it sits in the page's dark band. The pictures always show the same made-up
week: in them it is Tuesday, December 1, 2026, whenever they are taken.
`node site/pictures.js <folder>` writes them somewhere else, to look before replacing. Nothing is
written unless every picture came out right. After a
run, read each alt text in `index.html` against its picture.

`privacy.html` is not in this folder on purpose: The published privacy policy already lives beside
the site on the `gh-pages` branch, and `store/package.js` makes it from Easel's own page.
When the site is hosted somewhere else, copy `store/build/privacy-policy.html` next to it as
`privacy.html`.

## Look at it locally

```bash
python3 -m http.server 4178 --bind 127.0.0.1 --directory site
```

Then open http://127.0.0.1:4178/.

## Host it on GitHub Pages (free; what the privacy policy already uses)

The `gh-pages` branch is served at https://torty9.github.io/canvas-monitor/. Today it holds a
one-paragraph `index.html`, `privacy.html`, `connect.sh`, `easel-helper.tar.gz`, and the `h/` folders.

Publishing the site means replacing that `index.html` and adding `style.css` and `img/`.
**Never change or delete `connect.sh`, `easel-helper.tar.gz`, or anything under `h/`:** Copies of
Easel already installed download Easel's helper from there.

```bash
git worktree add /tmp/easel-pages gh-pages
cp site/index.html site/style.css /tmp/easel-pages/
cp -R site/img /tmp/easel-pages/
cd /tmp/easel-pages && git add index.html style.css img && git status
git commit -m "Website" && git push origin HEAD:gh-pages
cd - && git worktree remove /tmp/easel-pages
```

A domain of your own costs about $10–15 a year wherever the site is hosted. On GitHub Pages it is
a `CNAME` file on the branch plus one DNS record, and HTTPS is free.

## Host it on the GB10 instead

Possible, and also free, but the page is only up while the GB10 is on and its internet works,
and the machine is then reachable from the internet. Two ways that need no open router port:

**Cloudflare Tunnel.** Install `cloudflared` (it has an arm64 Linux build), serve this folder with
any web server on `127.0.0.1`, and point a tunnel at it. A stable address needs a domain whose DNS
is on Cloudflare (free plan; the domain itself is the $10–15 a year). Without a domain,
`cloudflared tunnel --url http://127.0.0.1:4178` gives a random `trycloudflare.com` address that
changes every time it restarts: fine for a test, not for a link on the store page.

**Tailscale Funnel.** With Tailscale on the GB10, `tailscale funnel 4178` publishes the local
server at `https://<machine-name>.<tailnet>.ts.net`. Free and stable, no domain needed, but the
address is long and names your tailnet.

Either way, serve the files with a real static server (Caddy or nginx) rather than
`python3 -m http.server`, run it as a service that starts on boot, and serve only this folder.
