/**
 * Build the static docs site from Markdown.
 *
 * Source of truth:
 *   docs/wiki/*.md and docs/wiki/_Sidebar.md
 *   docs/overview.md  (sidebar slug Overview)
 *   README.md         (sidebar slug Readme)
 *
 * Writes one HTML file per page plus docs.css into the output directory
 * (dist/docs during `npm run build`). Links stay relative so the same files
 * work at /VR-Heart-App/docs/ and, if a branch build includes them, under /next/docs/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_BLOB = 'https://github.com/3dhermit/VR-Heart-App/blob/main/';

const EXTRA = {
	Overview: 'docs/overview.md',
	Readme: 'README.md',
};

export async function buildDocs(outDir) {
	const wikiDir = path.join(root, 'docs', 'wiki');
	const sidebarSrc = fs.readFileSync(path.join(wikiDir, '_Sidebar.md'), 'utf8');
	const nav = parseSidebar(sidebarSrc);

	const pages = new Map();
	for (const name of fs.readdirSync(wikiDir)) {
		if (!name.endsWith('.md') || name === '_Sidebar.md') continue;
		const slug = name.slice(0, -3);
		pages.set(slug, path.join(wikiDir, name));
	}
	for (const [slug, rel] of Object.entries(EXTRA)) {
		pages.set(slug, path.join(root, rel));
	}

	for (const item of nav.items) {
		if (!pages.has(item.slug)) {
			throw new Error(`_Sidebar.md links to ${item.slug}, which has no source file`);
		}
	}

	const fileFor = (slug) => (slug === 'Home' ? 'index.html' : `${slug}.html`);
	const rendered = new Map();

	for (const [slug, src] of pages) {
		const md = fs.readFileSync(src, 'utf8');
		const marked = makeMarked(pages, fileFor);
		const body = marked.parse(md);
		const h1 = md.match(/^#\s+(.+)$/m);
		const pageTitle = h1 ? h1[1].replace(/[`*]/g, '') : slug;
		const docTitle = pageTitle === 'VR Heart App' ? pageTitle : `VR Heart App — ${pageTitle}`;
		const ids = collectIds(body);
		rendered.set(slug, { body, docTitle, ids, htmlName: fileFor(slug) });
	}

	const broken = [];
	for (const [slug, page] of rendered) {
		for (const href of linksIn(page.body)) {
			if (/^(https?:|mailto:|data:|#)/i.test(href)) {
				if (href.startsWith('#')) {
					const id = href.slice(1);
					if (id && !page.ids.has(id)) broken.push(`${slug}: missing #${id}`);
				}
				continue;
			}
			const [file, hash] = splitHash(href);
			if (!file || file.endsWith('.css')) continue;
			const targetSlug = [...rendered.entries()].find(([, p]) => p.htmlName === file)?.[0];
			if (!targetSlug) {
				broken.push(`${slug}: unknown page link ${href}`);
				continue;
			}
			if (hash && !rendered.get(targetSlug).ids.has(hash)) {
				broken.push(`${slug}: ${href} has no matching heading`);
			}
		}
	}
	if (broken.length) {
		throw new Error(`Docs links do not resolve:\n${broken.join('\n')}`);
	}

	fs.mkdirSync(outDir, { recursive: true });
	fs.writeFileSync(path.join(outDir, 'docs.css'), CSS);
	for (const [slug, page] of rendered) {
		const html = layout({
			docTitle: page.docTitle,
			body: page.body,
			nav,
			current: slug,
			fileFor,
		});
		fs.writeFileSync(path.join(outDir, page.htmlName), html);
	}
}

function makeMarked(pages, fileFor) {
	const marked = new Marked({ gfm: true });
	const ids = new Map();
	marked.use({
		renderer: {
			heading({ tokens, depth, text }) {
				const inner = this.parser.parseInline(tokens);
				let id = slugify(text);
				const seen = ids.get(id) || 0;
				ids.set(id, seen + 1);
				if (seen) id = `${id}-${seen}`;
				return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
			},
			link({ href, title, tokens }) {
				const resolved = resolveHref(href, pages, fileFor);
				const inner = this.parser.parseInline(tokens);
				const titleAttr = title ? ` title="${escapeAttr(title)}"` : '';
				const external = /^(https?:)?\/\//i.test(resolved);
				const rel = external ? ' rel="noopener"' : '';
				return `<a href="${escapeAttr(resolved)}"${titleAttr}${rel}>${inner}</a>`;
			},
		},
	});
	return marked;
}

function resolveHref(href, pages, fileFor) {
	if (!href) return href;
	const trimmed = href.trim();
	if (/^(https?:|mailto:|data:)/i.test(trimmed)) return trimmed;
	if (trimmed.toLowerCase().startsWith('javascript:')) return '#';
	if (trimmed.startsWith('#')) return trimmed;

	const { path: raw, hash } = splitHashPair(trimmed);
	let spec = raw.replace(/^\.\//, '');
	const aliases = {
		'docs/overview.md': 'Overview',
		'overview.md': 'Overview',
		'README.md': 'Readme',
		'docs/wiki/Home.md': 'Home',
	};
	if (aliases[spec]) spec = aliases[spec];
	else if (spec.startsWith('docs/wiki/') && spec.endsWith('.md')) spec = spec.slice('docs/wiki/'.length, -3);
	else if (spec.endsWith('.md')) {
		const stem = spec.slice(0, -3).split('/').pop();
		if (pages.has(stem)) spec = stem;
	}

	if (pages.has(spec)) return fileFor(spec) + hash;

	const repoPath = raw.replace(/^\.\//, '');
	if (repoPath && !repoPath.startsWith('#')) {
		return REPO_BLOB + repoPath.split('/').map(encodeURIComponent).join('/') + hash;
	}
	return trimmed;
}

function parseSidebar(src) {
	let brand = 'VR Heart App';
	const items = [];
	for (const line of src.split('\n')) {
		const heading = line.match(/^##\s+(.+?)\s*$/);
		if (heading) brand = heading[1];
		const item = line.match(/^- \[([^\]]+)\]\(([^)\s]+)\)\s*$/);
		if (item) items.push({ label: item[1], slug: item[2] });
	}
	return { brand, items };
}

function layout({ docTitle, body, nav, current, fileFor }) {
	const items = nav.items
		.map((item) => {
			const currentAttr = item.slug === current ? ' aria-current="page"' : '';
			return `<li><a href="${fileFor(item.slug)}"${currentAttr}>${escapeText(item.label)}</a></li>`;
		})
		.join('\n');
	return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(docTitle)}</title>
<link rel="icon" href="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNiIgZmlsbD0iIzEwMTQxOCIvPjxwYXRoIGQ9Ik0xNiAyNVM0IDE3IDQgMTBhNiA2IDAgMCAxIDEyIDAgNiA2IDAgMCAxIDEyIDBjMCA3LTEyIDE1LTEyIDE1eiIgZmlsbD0iI2I1MzAyYSIvPjwvc3ZnPg==">
<link rel="stylesheet" href="docs.css">
</head>
<body>
<div class="layout">
<nav class="nav" aria-label="Documentation">
<p class="brand"><a href="index.html">${escapeText(nav.brand)}</a></p>
<p class="back"><a href="../">Back to the lesson</a></p>
<ul>
${items}
</ul>
</nav>
<main class="content">
${body}
</main>
</div>
</body>
</html>
`;
}

function collectIds(html) {
	const ids = new Set();
	for (const match of html.matchAll(/\sid="([^"]+)"/g)) ids.add(match[1]);
	return ids;
}

function linksIn(html) {
	return [...html.matchAll(/<a\s+href="([^"]+)"/g)].map((m) => decodeAttr(m[1]));
}

function splitHash(href) {
	const i = href.indexOf('#');
	if (i < 0) return [href, ''];
	return [href.slice(0, i), href.slice(i + 1)];
}

function splitHashPair(href) {
	const i = href.indexOf('#');
	if (i < 0) return { path: href, hash: '' };
	return { path: href.slice(0, i), hash: href.slice(i) };
}

function slugify(text) {
	return text
		.toLowerCase()
		.trim()
		.replace(/<[^>]+>/g, '')
		.replace(/[`*_]/g, '')
		.replace(/[^\p{L}\p{N}\s-]/gu, '')
		.trim()
		.replace(/\s+/g, '-');
}

function escapeAttr(s) {
	return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function escapeText(s) {
	return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function decodeAttr(s) {
	return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<');
}

const CSS = `html { box-sizing: border-box; }
*, *::before, *::after { box-sizing: inherit; }
body {
	margin: 0;
	font: 17px/1.55 "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
	color: #1c1915;
	background: #f6f3ec;
}
.layout { display: flex; align-items: flex-start; min-height: 100vh; }
.nav {
	position: sticky;
	top: 0;
	width: 240px;
	flex: none;
	max-height: 100vh;
	overflow: auto;
	padding: 28px 18px 40px 22px;
	background: #17191c;
	color: #e7e1d6;
}
.brand { margin: 0 0 8px; font: 600 15px/1.3 system-ui, sans-serif; letter-spacing: 0.01em; }
.brand a { color: #fff; text-decoration: none; }
.back { margin: 0 0 18px; font: 13px/1.3 system-ui, sans-serif; }
.back a { color: #9fc6ef; }
.nav ul { list-style: none; margin: 0; padding: 0; }
.nav li { margin: 0; }
.nav li a {
	display: block;
	padding: 6px 8px;
	border-radius: 6px;
	color: #d7dee6;
	text-decoration: none;
	font: 14px/1.35 system-ui, sans-serif;
}
.nav li a:hover { background: #2a2e33; }
.nav li a[aria-current="page"] { background: #3a2a28; color: #f3d2cc; }
.content { flex: 1; min-width: 0; padding: 36px 48px 80px; max-width: 820px; }
.content h1 { font: 600 34px/1.2 system-ui, sans-serif; margin: 0 0 16px; letter-spacing: -0.02em; }
.content h2 { font: 600 22px/1.3 system-ui, sans-serif; margin: 32px 0 10px; }
.content h3 { font: 600 18px/1.3 system-ui, sans-serif; margin: 24px 0 8px; }
.content a { color: #8d2f2a; }
.content p, .content ul, .content ol { margin: 0 0 12px; }
.content ul, .content ol { padding-left: 1.3em; }
.content li { margin: 3px 0; }
.content code {
	font: 0.88em/1.4 ui-monospace, "Cascadia Code", "Source Code Pro", Menlo, monospace;
	background: #efe8da;
	padding: 0.1em 0.35em;
	border-radius: 4px;
}
.content pre {
	background: #17191c;
	color: #f3efe6;
	padding: 14px 16px;
	border-radius: 8px;
	overflow: auto;
	margin: 0 0 16px;
}
.content pre code { background: transparent; color: inherit; padding: 0; }
.content table { border-collapse: collapse; width: 100%; margin: 0 0 16px; font-size: 0.95em; }
.content th, .content td { border: 1px solid #ddd4c4; padding: 6px 8px; text-align: left; vertical-align: top; }
.content th { background: #efe8da; font-family: system-ui, sans-serif; }
.content blockquote { margin: 0 0 16px; padding: 4px 0 4px 14px; border-left: 3px solid #c4b8a4; color: #3d3832; }
@media (max-width: 760px) {
	.layout { display: block; }
	.nav { position: static; width: auto; max-height: none; }
	.content { padding: 24px 18px 64px; }
}
`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const out = process.argv[2] || path.join(root, 'dist', 'docs');
	buildDocs(out).then(() => {
		console.log(`docs written to ${out}`);
	});
}
