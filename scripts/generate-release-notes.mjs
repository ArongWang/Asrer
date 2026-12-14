#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

// Builds up to and including 1.1.3 embed the pre-rotation update signing key, so
// the first release signed with the current key has to be installed by hand once.
// Keep in sync with the rotation note in orbitUpdateSignature.ts.
const FIRST_VERSION_AUTO_UPDATE_VERIFIES = '1.1.4';

function fail(message) {
  console.error(`generate-release-notes: ${message}`);
  process.exit(1);
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
}

function parseVersion(value) {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value);
  return match ? match.slice(1).map(Number) : null;
}

function compareVersions(left, right) {
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return 0;
}

let version;
let output;
let base;
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (arg === '--version' || arg === '--output' || arg === '--base') {
    if (!process.argv[i + 1]) fail(`missing value for ${arg}`);
    if (arg === '--version') version = process.argv[++i];
    else if (arg === '--output') output = process.argv[++i];
    else base = process.argv[++i];
  } else {
    fail(`unknown argument: ${arg}`);
  }
}

const currentVersion = version && parseVersion(version);
if (!currentVersion) fail('--version must be a semantic version x.y.z');
const currentTag = `v${version}`;
let currentRef;
try {
  currentRef = git(['rev-parse', '--verify', `${currentTag}^{commit}`]);
} catch {
  currentRef = 'HEAD';
}

let previousTag;
if (base) {
  try {
    previousTag = git(['rev-parse', '--verify', `${base}^{commit}`]);
  } catch {
    fail(`base ref does not exist: ${base}`);
  }
} else {
  try {
    const tags = git(['tag', '--list', 'v*']).split('\n')
      .map(tag => ({ tag, parsed: parseVersion(tag) }))
      .filter(entry => entry.parsed && compareVersions(entry.parsed, currentVersion) < 0)
      .sort((a, b) => compareVersions(b.parsed, a.parsed));
    if (tags.length) previousTag = tags[0].tag;
  } catch (error) {
    fail(`could not list tags: ${error.message}`);
  }
}

let range;
if (previousTag) {
  range = `${previousTag}..${currentRef}`;
} else {
  range = currentRef;
}

let commits;
try {
  commits = git(['log', '--no-merges', '--format=%H', range]).split('\n').filter(Boolean);
} catch (error) {
  fail(`could not read commit range ${range}: ${error.message}`);
}

let stat;
try {
  if (previousTag) {
    stat = git(['diff', '--shortstat', `${previousTag}..${currentRef}`]);
  } else {
    const emptyTree = git(['hash-object', '-t', 'tree', '--stdin']).trim();
    stat = git(['diff', '--shortstat', emptyTree, currentRef]);
  }
} catch (error) {
  fail(`could not calculate diff statistics: ${error.message}`);
}
const counts = { files: 0, insertions: 0, deletions: 0 };
const fileMatch = /([\d,]+) files? changed/.exec(stat);
const insertionMatch = /([\d,]+) insertions?\(\+\)/.exec(stat);
const deletionMatch = /([\d,]+) deletions?\(-\)/.exec(stat);
if (fileMatch) counts.files = Number(fileMatch[1].replaceAll(',', ''));
if (insertionMatch) counts.insertions = Number(insertionMatch[1].replaceAll(',', ''));
if (deletionMatch) counts.deletions = Number(deletionMatch[1].replaceAll(',', ''));

const groups = new Map([
  ['新功能', []], ['修复', []], ['性能', []], ['构建与发布', []], ['重构', []], ['其它', []],
]);
const groupFor = type => ({ feat: '新功能', fix: '修复', perf: '性能', build: '构建与发布', ci: '构建与发布', refactor: '重构' }[type] ?? '其它');
const versionNotes = [];
for (const hash of commits) {
  let content;
  try {
    content = git(['show', '-s', '--format=%s%n%b', hash]);
  } catch (error) {
    fail(`could not read commit ${hash}: ${error.message}`);
  }
  const [subject = '', ...bodyLines] = content.split('\n');
  const bump = /^chore:\s*bump to (\d+\.\d+\.\d+)\s*$/i.exec(subject);
  if (bump) {
    versionNotes.push(`- 版本更新至 ${bump[1]}`);
    continue;
  }
  const conventional = /^([a-zA-Z]+)(?:\([^)]*\))?!?:\s*(.*)$/.exec(subject);
  const theme = conventional ? conventional[2].trim() : subject.trim();
  // Commit bodies on GitHub wrap each bullet across lines until the sentence ends,
  // so a bullet continues on the following lines until one ends with punctuation.
  const bullets = [];
  let current = null;
  for (const raw of bodyLines) {
    const line = raw.trimEnd();
    if (line === '') {
      current = null;
      continue;
    }
    if (/^[-*] /.test(line)) {
      current = { text: line.slice(2) };
      bullets.push(current);
      continue;
    }
    if (current && !/[.:;!?]$/.test(current.text)) {
      current.text += ' ' + line.trim();
      continue;
    }
    current = null;
  }
  const item = [`- ${theme}`, ...bullets.map(bullet => `  - ${bullet.text}`)].join('\n');
  groups.get(conventional ? groupFor(conventional[1].toLowerCase()) : '其它').push(item);
}

const previousLabel = previousTag ? (typeof previousTag === 'string' && previousTag.startsWith('v') ? previousTag : base) : '首个提交';
const currentLabel = currentTag;
const lines = [
  `## Aster ${version}`,
  '',
  `本次发布涵盖 **${previousLabel} → ${currentLabel}** 的改动（${commits.length} 个提交，${counts.files} 个文件，+${counts.insertions} / −${counts.deletions}）。`,
];
if (versionNotes.length) lines.push('', ...versionNotes);
for (const [heading, items] of groups) {
  if (items.length) lines.push('', `### ${heading}`, '', ...items.flatMap((item, index) => index ? ['', item] : [item]));
}
// The manifest is published by .github/workflows/release-manifest.yml once both
// installers are attached, so the notes should describe automatic updates rather
// than telling people to download by hand.
const upgradeNotes = version === FIRST_VERSION_AUTO_UPDATE_VERIFIES
  ? [
    '**本版本需要手动安装一次。** 1.1.3 及更早版本内置的是旧的更新签名公钥，无法验证本次发布的 update/latest.json。',
    '',
    '手动覆盖安装本版本后，之后的版本即可在应用内「检查更新」→「安装更新」自动升级。',
  ]
  : [
    '1.1.3 及更早版本内置的是旧的更新签名公钥，无法自动安装本次发布；这些版本需要手动下载安装本版本一次。',
    '',
    '已安装 1.1.4 或更新版本的用户，可在应用内「检查更新」后点击「安装更新」升级。',
    '',
    '两个平台的安装包都上传后，CI 会签名发布 update/latest.json，应用按其中的 sha256 校验下载内容。',
  ];

lines.push(
  '',
  '### 安装包',
  '',
  '| 平台 | 安装包 |',
  '| --- | --- |',
  `| macOS Apple Silicon | Aster-${version}-darwin-arm64.dmg |`,
  `| Windows x64 | Aster-${version}-win32-x64-setup.exe |`,
  '',
  '### 升级方式',
  '',
  ...upgradeNotes,
);
const result = `${lines.join('\n')}\n`;
if (output) {
  try {
    writeFileSync(output, result);
  } catch (error) {
    fail(`could not write ${output}: ${error.message}`);
  }
} else {
  process.stdout.write(result);
}
