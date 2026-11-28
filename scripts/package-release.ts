#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";





/*
 * Produces the two commercial editions as verified tarballs.
 *   - source: complete source the buyer installs themselves (no .env, no node_modules, no build output, no secrets, no demo data)
 *   - managed: operator-side deployment bundle (no application source at all: .next output, dependency manifest, migrations)
 *
 * Usage: node scripts/package-release.ts [source|managed|all] [--skip-build]
 * Env:   RELEASE_ROOT (staging override), RELEASE_DATE_EPOCH (fixed archive epoch)
 */





const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
function toArchivePath(filePath: string): string {
  if (process.platform !== "win32") return filePath;

  return execFileSync("cygpath", ["-u", filePath], {
    encoding: "utf8",
  }).trim();
}
const manifest = JSON.parse(
  readFileSync(path.join(ROOT, "release", "manifest.json"), "utf8"),
);
const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
const VERSION = manifest.product.version;
if (VERSION !== pkg.version)
  throw new Error(
    `manifest version ${VERSION} differs from package.json ${pkg.version}`,
  );

const DEMO_PATHS = new Set([
  "scripts/demo.ts",
  "public/images/headphones.webp",
  "public/images/television.webp",
  "public/images/speaker.webp",
  "public/images/laptop.webp",
  "public/images/receiver.webp",
  "public/images/keyboard.webp",
  "public/images/ssd.webp",
  "public/images/monitors.webp",
]);
const INTERNAL_DOCS = new Set([
  "docs/audit-2026-11-21.md",
  "docs/remediation-phase1.md",
  "docs/remediation-phase2.md",
  "docs/release-report.md",
]);
const DEMO_MARKERS = [
  "+1202555010",
  "The Hi-Fi Room",
  "Pixel House",
  "Byte & Co",
  "Orbit Electronics",
  "scripts/demo.ts",
];
const SECRET_PATTERNS = [
  /(SETUP_TOKEN|APP_SECRET_KEY|OTP_WEBHOOK_SECRET|TWILIO_AUTH_TOKEN|DATABASE_URL)\s*=\s*["'][^"'\s]{8,}/g,
  /(password_hash|passwordHash)\s*:\s*["'][0-9a-f]{32,}/g,
];
const SKIP_DIRS = new Set([
  ".git",
  ".next",
  "node_modules",
  "dist",
  ".artifacts",
  "playwright-report",
  ".DS_Store",
  ".claude",
  ".vscode",
  "coverage",
  "tsconfig.tsbuildinfo",
]);
const SOURCE_IMAGE = new Set([
  "public/images/hero-audio.svg",
  "public/images/hero-visual.svg",
  "public/images/hero-compute.svg",
]);
const SOURCE_DOC = new Set([
  "docs/installation.md",
  "docs/deployment.md",
  "docs/operators.md",
  "docs/backups.md",
  "docs/security-integrations.md",
  "docs/commercial-license.md",
]);
const SOURCE_SCRIPTS = new Set([
  "scripts/maintain.ts",
  "scripts/recover-owner.ts",
  "scripts/backup.sh",
  "scripts/verify-release.sh",
  "scripts/smoke.mjs",
  "scripts/security.mjs",
  "scripts/unit-security.ts",
  "scripts/verify-install.mjs",
  "scripts/phase4.mjs",
]);
const SOURCE_ROOT_FILES = new Set([
  "package.json",
  "package-lock.json",
  "README.md",
  "HANDOVER-NOTES.md",
  "LICENSE",
  "CHANGELOG.md",
  ".env.example",
  "next.config.ts",
  "drizzle.config.ts",
  "tsconfig.json",
  "postcss.config.mjs",
  "eslint.config.mjs",
  "vitest.config.ts",
]);
const MANAGED_ROOT_FILES = new Set([
  "package.json",
  "package-lock.json",
  "README.managed.md",
  "LICENSE",
  "CHANGELOG.md",
  ".env.example",
  "next.config.ts",
  "drizzle.config.ts",
]);

function walk(
  dir: string,
  out: string[] = [],
  includeBuild = false,
  root = dir,
) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name) && !(includeBuild && entry.name === ".next"))
      continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out, includeBuild, root);
    else if (entry.isFile() || entry.isSymbolicLink()) out.push(full);
  }
  return out;
}
function copyInto(files: string[], dest: string) {
  for (const file of files) {
    const rel = path.relative(ROOT, file);
    const target = path.join(dest, rel);
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(file, target);
  }
}
function isText(buffer: Buffer) {
  const probe = buffer.subarray(0, 4096);
  for (const b of probe) if (b === 0) return false;
  if (buffer.length > 4096) return true;
  return buffer.every(
    (b) => b === 0x0d || b === 0x0a || b === 0x09 || b >= 0x20,
  );
}
function scanTree(dir: string, includeBuild = false) {
  const files = walk(dir, [], includeBuild);
  const violations: string[] = [];
  for (const file of files) {
    if (lstatSync(file).isSymbolicLink()) {
      violations.push(
        `${path.relative(ROOT, file)}: symbolic links are not allowed in release packages`,
      );
      continue;
    }
    const buffer = readFileSync(file);
    if (!isText(buffer)) continue;
    const text = buffer.toString("utf8");
    for (const regex of SECRET_PATTERNS) {
      for (const match of text.matchAll(regex)) {
        const value = match[match.length - 1] ?? "";
        if (
          !/^(replace-this|changeme|your-?|change_me|example|TODO|build-placeholder|test-placeholder)/i.test(
            value,
          )
        )
          violations.push(
            `${path.relative(ROOT, file)}: contains credential-looking value ${value.slice(0, 20)}…`,
          );
      }
    }
    for (const marker of DEMO_MARKERS)
      if (text.includes(marker))
        violations.push(
          `${path.relative(ROOT, file)}: demo marker "${marker}"`,
        );
  }
  return { files, violations };
}
function build(edition: "source" | "managed", dir: string) {
  run("npm", ["ci"], dir);
  run("npm", ["run", "build"], dir);
}
function run(cmd: string, args: string[], cwd: string) {
  execFileSync(cmd, args, { cwd, stdio: "inherit", env: process.env });
}
/**
 * Turbopack records external packages as hashed symlinks under .next/node_modules that point at the BUILD machine's
 * node_modules (absolute paths). Left as-is they dangle on any deploy host and leak operator paths. Rewrite every
 * such symlink to a relative link into the deployed package's own node_modules (created by `npm ci --omit=dev`).
 */
function relativizeBuildSymlinks(dir: string, buildDir: string) {
  const buildNodeModules = path.resolve(buildDir, "node_modules");

  const walkLinks = (currentDir: string) => {
    for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
      const full = path.join(currentDir, entry.name);

      if (entry.isSymbolicLink()) {
        const target = readlinkSync(full);
        const resolved = path.resolve(path.dirname(full), target);
        const relativeTarget = path.relative(buildNodeModules, resolved);

        if (
          !relativeTarget ||
          relativeTarget === ".." ||
          relativeTarget.startsWith(`..${path.sep}`) ||
          path.isAbsolute(relativeTarget)
        ) {
          throw new Error(
            `Build symlink points outside build node_modules: ${full} -> ${target}`,
          );
        }

        if (!existsSync(resolved)) {
          throw new Error(`Build symlink target does not exist: ${resolved}`);
        }

        rmSync(full, { recursive: true, force: true });

        cpSync(resolved, full, {
          recursive: true,
          dereference: true,
        });

        if (lstatSync(full).isSymbolicLink()) {
          throw new Error(`Failed to replace build symlink: ${full}`);
        }
      } else if (entry.isDirectory()) {
        walkLinks(full);
      }
    }
  };

  const nextNodeModules = path.join(dir, ".next", "node_modules");

  if (existsSync(nextNodeModules)) {
    walkLinks(nextNodeModules);
  }
}
function cleanup(edition: "source" | "managed", dir: string) {
  rmSync(path.join(dir, "node_modules"), { recursive: true, force: true });
  rmSync(path.join(dir, "next-env.d.ts"), { force: true });
  if (edition === "source")
    rmSync(path.join(dir, ".next"), { recursive: true, force: true });
}
function wanted(edition: "source" | "managed") {
  const list: string[] = [];
  for (const rel of [
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "postcss.config.mjs",
    "eslint.config.mjs",
    "vitest.config.ts",
    "next.config.ts",
    "drizzle.config.ts",
    "README.managed.md",
    "README.md",
    "HANDOVER-NOTES.md",
    "LICENSE",
    "CHANGELOG.md",
    ".env.example",
  ]) {
    if (edition === "source") {
      if (SOURCE_ROOT_FILES.has(rel)) list.push(rel);
    } else {
      if (MANAGED_ROOT_FILES.has(rel)) list.push(rel);
    }
  }
  for (const file of walk(path.join(ROOT, "drizzle"))) {
    const rel = path.relative(ROOT, file).split(path.sep).join("/");
    if (rel.startsWith("drizzle/")) list.push(rel);
  }
  for (const file of walk(path.join(ROOT, "public"), [], false)) {
    const rel = path.relative(ROOT, file).split(path.sep).join("/");
    if (SOURCE_IMAGE.has(rel)) list.push(rel);
  }
  if (edition === "source") {
    for (const file of (existsSync(path.join(ROOT, "tests")) ? walk(path.join(ROOT, "tests")) : [])) {
      const rel = path.relative(ROOT, file).split(path.sep).join("/");
      if (rel.startsWith("tests/")) list.push(rel);
    }
    for (const file of walk(path.join(ROOT, "src"))) {
      const rel = path.relative(ROOT, file).split(path.sep).join("/");
      if (rel.startsWith("src/")) list.push(rel);
    }
    for (const file of walk(path.join(ROOT, "scripts"))) {
      const rel = path.relative(ROOT, file).split(path.sep).join("/");
      if (SOURCE_SCRIPTS.has(rel)) list.push(rel);
    }
    for (const file of (existsSync(path.join(ROOT, "docs")) ? walk(path.join(ROOT, "docs")) : [])) {
      const rel = path.relative(ROOT, file).split(path.sep).join("/");
      if (SOURCE_DOC.has(rel)) list.push(rel);
    }
  }
  // Never ship demo files or internal-only documentation.
  return [...new Set(list)].filter(
    (rel) =>
      (!DEMO_PATHS.has(rel) &&
        !INTERNAL_DOCS.has(rel) &&
        rel !== ".env" &&
        !rel.startsWith(".env.")) ||
      rel === ".env.example",
  );
}
function main() {
  const editionFilter = ["source", "managed", "all"].includes(process.argv[2])
    ? process.argv[2]
    : "all";
  const skipBuild = process.argv.includes("--skip-build");
  const stagingRoot = path.resolve(
    process.env.RELEASE_ROOT ?? path.join(DIST, "staging"),
  );

  const relativeStaging = path.relative(DIST, stagingRoot);

  if (
    !relativeStaging ||
    relativeStaging === ".." ||
    relativeStaging.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativeStaging) ||
    relativeStaging.includes(path.sep)
  ) {
    throw new Error(
      "RELEASE_ROOT must be a dedicated direct subdirectory of dist",
    );
  }

  if (existsSync(stagingRoot) && lstatSync(stagingRoot).isSymbolicLink()) {
    throw new Error("RELEASE_ROOT cannot be a symbolic link");
  }

  rmSync(stagingRoot, { recursive: true, force: true });
  mkdirSync(stagingRoot, { recursive: true });
  const editions: Array<"source" | "managed"> =
    editionFilter === "all"
      ? ["source", "managed"]
      : [editionFilter as "source" | "managed"];
  interface Artifact {
    edition: "source" | "managed";
    file: string;
    sizeBytes: number;
    sha256: string;
    files: number;
    bytes: number;
    notes: string;
  }
  const existing = existsSync(path.join(DIST, "release-manifest.json"))
    ? JSON.parse(readFileSync(path.join(DIST, "release-manifest.json"), "utf8"))
    : { artifacts: [] };
  const fresh: Artifact[] = [];
  if (editions.includes("source")) {
    const missingDocs = [...SOURCE_DOC].filter((rel) => !existsSync(path.join(ROOT, rel)));
    if (missingDocs.length) throw new Error(`Missing required source documentation: ${missingDocs.join(", ")}`);
  }
  for (const edition of editions) {
    const staging = path.join(stagingRoot, edition);
    const dir = path.join(staging, `circuit-marketplace-${VERSION}-${edition}`);
    mkdirSync(dir, { recursive: true });
    const files = wanted(edition).map((rel) => path.join(ROOT, rel));

    copyInto(files, dir);

    const packageJsonPath = path.join(dir, "package.json");

    const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));

    delete packageJson.scripts?.release;
    delete packageJson.scripts?.verify;

    writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2) + "\n");
    if (edition === "managed" && !skipBuild) {
      // Build inside a temporary full-source copy and keep only the build output. The buyer never sees the source tree.
      const buildDir = path.join(stagingRoot, "_build-full");
      rmSync(buildDir, { recursive: true, force: true });
      mkdirSync(buildDir, { recursive: true });
      copyInto(
        wanted("source").map((rel) => path.join(ROOT, rel)),
        buildDir,
      );
      build("managed", buildDir);
      rmSync(path.join(dir, ".next"), { recursive: true, force: true });
      cpSync(path.join(buildDir, ".next"), path.join(dir, ".next"), {
        recursive: true,
        verbatimSymlinks: true,
      });
      if (!existsSync(path.join(dir, ".next", "BUILD_ID")))
        throw new Error(`managed edition has no .next output`);
      relativizeBuildSymlinks(dir, buildDir);
      rmSync(buildDir, { recursive: true, force: true });
    } else if (!skipBuild) {
      build("source", dir);
    }
    if (
      edition === "managed" &&
      !existsSync(path.join(dir, ".next", "BUILD_ID"))
    )
      throw new Error(`managed edition has no .next output`);
    cleanup(edition, dir);
    const { files: scanned, violations } = scanTree(dir, edition === "managed");
    if (violations.length)
      throw new Error(
        `${edition} edition contains forbidden material:\n  ${violations.join("\n  ")}`,
      );
    const required =
      edition === "source"
        ? [
            "package.json",
            "package-lock.json",
            "LICENSE",
            ".env.example",
            "src/proxy.ts",
            "src/db/schema.ts",
            "drizzle/0000_marketplace_initial.sql",
            "docs/installation.md",
            "docs/commercial-license.md",
            "public/images/hero-audio.svg",
          ]
        : [
            "package.json",
            "package-lock.json",
            "README.managed.md",
            ".next/BUILD_ID",
            "drizzle/0000_marketplace_initial.sql",
            "public/images/hero-audio.svg",
          ];
    const missing = required.filter((rel) => !existsSync(path.join(dir, rel)));
    if (missing.length)
      throw new Error(`${edition} edition is missing: ${missing.join(", ")}`);
    const archive = path.join(
      DIST,
      `circuit-marketplace-${VERSION}-${edition}.tar.gz`,
    );
    rmSync(archive, { force: true });
    const epoch = process.env.RELEASE_DATE_EPOCH ?? "1780000000";
    const archivePath = toArchivePath(archive);
    const stagingPath = toArchivePath(staging);

    execFileSync(
      "tar",
      [
        "--sort=name",
        "--mtime",
        `@${epoch}`,
        "--owner=0",
        "--group=0",
        "--numeric-owner",
        "-czf",
        archivePath,
        "-C",
        stagingPath,
        `circuit-marketplace-${VERSION}-${edition}`,
      ],
      { stdio: "inherit" },
    );
// MANAGED_ROOT_FILES
    const sha = execFileSync("sha256sum", [archivePath], { encoding: "utf8" })
      .trim()
      .split(/\s+/)[0];
    const stats = scanned.reduce(
      (acc, file) => {
        const s = statSync(file);
        acc.files++;
        acc.bytes += s.size;
        return acc;
      },
      { files: 0, bytes: 0 },
    );
    fresh.push({
      edition,
      file: path.relative(ROOT, archive),
      sizeBytes: statSync(archive).size,
      sha256: sha,
      files: stats.files,
      bytes: stats.bytes,
      notes:
        edition === "source"
          ? "complete source; the buyer builds it"
          : "operator-side deployment bundle; never delivered to a buyer",
    } as Artifact);
    console.log(`\n✓ ${edition}: ${path.relative(ROOT, archive)}`);
    console.log(
      `  ${stats.files} files (${scanned.length} scanned incl. build output), ${stats.bytes} bytes, ${(statSync(archive).size / 1048576).toFixed(1)} MB`,
    );
    console.log(`  sha256 ${sha}`);
  }
  rmSync(stagingRoot, { recursive: true, force: true });
  const stale = ((existing.artifacts ?? []) as Artifact[]).filter(
    (a) => !editions.includes(a.edition),
  );
  const final = [...stale, ...fresh];
  writeFileSync(
    path.join(DIST, "SHA256SUMS"),
    final.map((a) => `${a.sha256}  ${a.file}`).join("\n") + "\n",
  );
  writeFileSync(
    path.join(DIST, "release-manifest.json"),
    JSON.stringify(
      {
        product: manifest.product.name,
        displayName: manifest.product.displayName,
        version: VERSION,
        license: manifest.product.license,
        generatedAt: new Date().toISOString(),
        generator: "scripts/package-release.ts",
        artifacts: final,
        notes:
          "Checksums are SHA-256 of the tarball files in this directory. The managed edition is operator-side and must never be delivered to a buyer.",
      },
      null,
      2,
    ),
  );
  console.log("\n✓ dist/SHA256SUMS and dist/release-manifest.json written");
}
main();
